import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { io } from 'socket.io-client';
import './Chat.css';
import { useAuth } from '../context/AuthContext';
import { API_URL } from '../config';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faPaperPlane, faArrowLeft, faImage } from '@fortawesome/free-solid-svg-icons';

// Built-in gray circle, so no external image is needed
const DEFAULT_AVATAR =
    'data:image/svg+xml;utf8,' +
    encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><circle cx="20" cy="20" r="20" fill="#bbb"/></svg>'
    );

// Uploaded files come back as "/uploads/xyz.png", so point them at the backend
const fileSrc = (path) => {
    if (!path) return DEFAULT_AVATAR;
    if (path.startsWith('http') || path.startsWith('data:')) return path;
    return `${API_URL}${path}`;
};

// Size limit for pictures sent in chat
const chatImageStyle = {
    display: 'block',
    maxWidth: '240px',
    maxHeight: '280px',
    width: 'auto',
    height: 'auto',
    objectFit: 'cover',
    borderRadius: '12px',
    marginBottom: '4px',
    cursor: 'pointer'
};

// Style for the "send picture" button
const attachBtnStyle = {
    background: 'none',
    border: 'none',
    fontSize: '20px',
    padding: '0 10px',
    cursor: 'pointer',
    color: '#888'
};

const Chat = () => {
    const { userId: paramUserId } = useParams();
    const navigate = useNavigate();
    const { user, token } = useAuth();

    const [users, setUsers] = useState([]);
    const [selectedUser, setSelectedUser] = useState(null);
    const [messages, setMessages] = useState([]);
    const [input, setInput] = useState('');
    const [loadingMessages, setLoadingMessages] = useState(false);
    const [uploading, setUploading] = useState(false);
    const messagesEndRef = useRef(null);
    const fileInputRef = useRef(null);

    // Keep a ref to selectedUser so socket callbacks read the latest value
    const selectedUserRef = useRef(selectedUser);
    useEffect(() => {
        selectedUserRef.current = selectedUser;
    }, [selectedUser]);

    // Socket instance stored in a ref so it persists across renders but isn't shared
    const socketRef = useRef(null);

    // --- Connect socket once per mount, register current user ---
    useEffect(() => {
        if (!user || !token) return;

        const newSocket = io(API_URL, { transports: ['websocket', 'polling'] });
        socketRef.current = newSocket;

        newSocket.on('connect', () => {
            newSocket.emit('register', user.id);
        });

        newSocket.on('receive_message', (msg) => {
            setMessages(prev => {
                const isInConversation =
                    (msg.senderId === user.id && msg.receiverId === selectedUserRef.current?.id) ||
                    (msg.senderId === selectedUserRef.current?.id && msg.receiverId === user.id);
                if (!isInConversation) return prev;
                // Deduplicate (sender receives an echo back)
                if (prev.some(m => m.id === msg.id)) return prev;
                return [...prev, msg];
            });
        });

        return () => {
            newSocket.disconnect();
            socketRef.current = null;
        };
    }, [user, token]);

    // --- Load user list ---
    useEffect(() => {
        if (!token) return;
        fetch(`${API_URL}/api/users`, { headers: { Authorization: `Bearer ${token}` } })
            .then(r => r.json())
            .then(data => {
                if (Array.isArray(data)) {
                    setUsers(data);
                    if (paramUserId) {
                        const found = data.find(u => u.id === paramUserId);
                        if (found) setSelectedUser(found);
                    }
                }
            })
            .catch(console.error);
    }, [token, paramUserId]);

    // --- Load message history when a user is selected ---
    useEffect(() => {
        if (!selectedUser || !token) return;
        setLoadingMessages(true);
        fetch(`${API_URL}/api/chat/${selectedUser.id}`, { headers: { Authorization: `Bearer ${token}` } })
            .then(r => r.json())
            .then(data => {
                if (Array.isArray(data)) setMessages(data);
            })
            .catch(console.error)
            .finally(() => setLoadingMessages(false));
    }, [selectedUser, token]);

    // Scroll to the latest message
    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages]);

    const openConversation = (u) => {
        setSelectedUser(u);
        setMessages([]);
        navigate(`/chat/${u.id}`);
    };

    const sendMessage = (e) => {
        e.preventDefault();
        if (!input.trim() || !socketRef.current || !selectedUser) return;
        socketRef.current.emit('send_message', {
            senderId: user.id,
            receiverId: selectedUser.id,
            content: input.trim()
        });
        setInput('');
    };

    // Upload a picture, then send it as a chat message
    const handleImageSelect = async (e) => {
        const file = e.target.files && e.target.files[0];
        e.target.value = ''; // lets you pick the same file again later
        if (!file || !selectedUser || !socketRef.current) return;
        if (!file.type.startsWith('image/')) {
            alert('Please choose an image file.');
            return;
        }
        if (file.size > 5 * 1024 * 1024) {
            alert('Image must be under 5 MB.');
            return;
        }
        setUploading(true);
        try {
            const formData = new FormData();
            formData.append('image', file);
            const res = await fetch(`${API_URL}/api/chat/upload`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${token}` },
                body: formData
            });
            const text = await res.text();
            let data = {};
            try { data = JSON.parse(text); } catch { /* empty or non-JSON body */ }
            if (!res.ok || !data.image) throw new Error(data.error || `Upload failed (${res.status})`);
            socketRef.current.emit('send_message', {
                senderId: user.id,
                receiverId: selectedUser.id,
                content: '',
                image: data.image
            });
        } catch (err) {
            alert(err.message || 'Could not send the image.');
        } finally {
            setUploading(false);
        }
    };

    const formatTime = (ts) => {
        const d = new Date(ts);
        return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    };

    return (
        <div className="chat-container">
            {/* Sidebar — user list */}
            <div className="chat-sidebar">
                <div className="chat-sidebar-header">
                    <h3>Messages</h3>
                </div>
                {users.length === 0 ? (
                    <div className="chat-no-users">
                        <p>No other users yet.</p>
                        <small>Register a second account to start chatting!</small>
                    </div>
                ) : (
                    <ul className="chat-user-list">
                        {users.map(u => (
                            <li
                                key={u.id}
                                className={`chat-user-item ${selectedUser?.id === u.id ? 'active' : ''}`}
                                onClick={() => openConversation(u)}
                            >
                                <img
                                    src={fileSrc(u.avatar)}
                                    alt={u.username}
                                    className="chat-user-avatar"
                                    onError={(e) => { e.target.src = DEFAULT_AVATAR; }}
                                />
                                <span className="chat-user-name">{u.username}</span>
                            </li>
                        ))}
                    </ul>
                )}
            </div>

            {/* Main conversation area */}
            <div className="chat-main">
                {selectedUser ? (
                    <>
                        {/* Header */}
                        <div className="chat-header">
                            <button className="chat-back-btn" onClick={() => { setSelectedUser(null); navigate('/chat'); }}>
                                <FontAwesomeIcon icon={faArrowLeft} />
                            </button>
                            <img
                                src={fileSrc(selectedUser.avatar)}
                                alt={selectedUser.username}
                                className="chat-header-avatar"
                                onError={(e) => { e.target.src = DEFAULT_AVATAR; }}
                            />
                            <span className="chat-header-name">{selectedUser.username}</span>
                        </div>

                        {/* Messages */}
                        <div className="chat-messages">
                            {loadingMessages && <p className="chat-loading">Loading messages…</p>}
                            {!loadingMessages && messages.length === 0 && (
                                <div className="chat-empty">
                                    <p>No messages yet.</p>
                                    <small>Say hello to {selectedUser.username}! 👋</small>
                                </div>
                            )}
                            {messages.map((msg) => {
                                const isMine = msg.senderId === user.id;
                                return (
                                    <div key={msg.id} className={`chat-bubble-row ${isMine ? 'mine' : 'theirs'}`}>
                                        <div className={`chat-bubble ${isMine ? 'bubble-mine' : 'bubble-theirs'}`}>
                                            {msg.image && (
                                                <a href={fileSrc(msg.image)} target="_blank" rel="noreferrer">
                                                    <img
                                                        src={fileSrc(msg.image)}
                                                        alt="Sent"
                                                        style={chatImageStyle}
                                                    />
                                                </a>
                                            )}
                                            {msg.content && <p>{msg.content}</p>}
                                            <span className="chat-time">{formatTime(msg.timestamp)}</span>
                                        </div>
                                    </div>
                                );
                            })}
                            <div ref={messagesEndRef} />
                        </div>

                        {/* Input */}
                        <form className="chat-input-bar" onSubmit={sendMessage}>
                            <input
                                type="file"
                                accept="image/*"
                                ref={fileInputRef}
                                onChange={handleImageSelect}
                                style={{ display: 'none' }}
                            />
                            <button
                                type="button"
                                style={{ ...attachBtnStyle, opacity: uploading ? 0.5 : 1 }}
                                onClick={() => fileInputRef.current && fileInputRef.current.click()}
                                disabled={uploading}
                                title="Send a picture"
                            >
                                <FontAwesomeIcon icon={faImage} />
                            </button>
                            <input
                                type="text"
                                placeholder={uploading ? 'Sending picture…' : `Message ${selectedUser.username}…`}
                                value={input}
                                onChange={(e) => setInput(e.target.value)}
                                autoFocus
                            />
                            <button type="submit" disabled={!input.trim()} className="chat-send-btn">
                                <FontAwesomeIcon icon={faPaperPlane} />
                            </button>
                        </form>
                    </>
                ) : (
                    <div className="chat-placeholder">
                        <h3>Select a conversation</h3>
                        <p>Choose a user from the left to start chatting in real-time.</p>
                    </div>
                )}
            </div>
        </div>
    );
};

export default Chat;
