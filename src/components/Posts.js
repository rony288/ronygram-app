import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faComment, faHeart, faTrash, faPaperPlane, faImage } from '@fortawesome/free-solid-svg-icons';
import './Posts.css';
import { useAuth } from '../context/AuthContext';
import { API_URL, parseResponse } from '../config';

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

const formatDate = (ts) => new Date(ts).toLocaleString([], {
    month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
});

const createBoxStyle = {
    background: '#fff',
    border: '1px solid #dbdbdb',
    borderRadius: '8px',
    padding: '14px',
    marginBottom: '20px'
};

const smallBtnStyle = {
    border: 'none',
    borderRadius: '6px',
    padding: '8px 14px',
    fontWeight: 600,
    cursor: 'pointer'
};

const Posts = () => {
    const { user, token } = useAuth();

    const [posts, setPosts] = useState([]);
    const [loaded, setLoaded] = useState(false);
    const [loadError, setLoadError] = useState('');

    // Create-post box
    const [file, setFile] = useState(null);
    const [preview, setPreview] = useState('');
    const [caption, setCaption] = useState('');
    const [posting, setPosting] = useState(false);
    const fileRef = useRef(null);

    // Comments
    const [activeCommentBox, setActiveCommentBox] = useState(null);
    const [commentInput, setCommentInput] = useState('');

    const authHeaders = { Authorization: `Bearer ${token}` };

    // Load the shared feed from the backend
    const loadPosts = useCallback(async () => {
        if (!token) return;
        try {
            const res = await fetch(`${API_URL}/api/posts`, {
                headers: { Authorization: `Bearer ${token}` }
            });
            const data = await parseResponse(res);
            if (res.ok && Array.isArray(data)) {
                setPosts(data);
                setLoadError('');
            } else {
                setLoadError(data.error || `Could not load posts (${res.status})`);
            }
        } catch {
            setLoadError('Could not reach the server. It may be waking up, so try again in a minute.');
        } finally {
            setLoaded(true);
        }
    }, [token]);

    // Load once, then refresh every 10 seconds so other users' posts appear
    useEffect(() => {
        loadPosts();
        const timer = setInterval(loadPosts, 10000);
        return () => clearInterval(timer);
    }, [loadPosts]);

    // Free the preview image when it changes or the page closes
    useEffect(() => {
        return () => { if (preview) URL.revokeObjectURL(preview); };
    }, [preview]);

    const replacePost = (updated) => {
        setPosts(prev => prev.map(p => (p.id === updated.id ? updated : p)));
    };

    // ---------- Create a post ----------
    const handlePickFile = (e) => {
        const picked = e.target.files && e.target.files[0];
        e.target.value = '';
        if (!picked) return;
        if (!picked.type.startsWith('image/')) {
            alert('Please choose an image file.');
            return;
        }
        if (picked.size > 5 * 1024 * 1024) {
            alert('Image must be under 5 MB.');
            return;
        }
        setFile(picked);
        setPreview(URL.createObjectURL(picked));
    };

    const handleShare = async () => {
        if (!file || posting) return;
        setPosting(true);
        try {
            const formData = new FormData();
            formData.append('image', file);
            formData.append('caption', caption);
            const res = await fetch(`${API_URL}/api/posts`, {
                method: 'POST',
                headers: authHeaders,
                body: formData
            });
            const data = await parseResponse(res);
            if (!res.ok) throw new Error(data.error || `Post failed (${res.status})`);
            setPosts(prev => [data, ...prev]);
            setFile(null);
            setPreview('');
            setCaption('');
        } catch (err) {
            alert(err.message);
        } finally {
            setPosting(false);
        }
    };

    // ---------- Like / delete / comment ----------
    const handleLike = async (id) => {
        try {
            const res = await fetch(`${API_URL}/api/posts/${id}/like`, {
                method: 'POST',
                headers: authHeaders
            });
            const data = await parseResponse(res);
            if (res.ok) replacePost(data);
        } catch (err) {
            console.error(err);
        }
    };

    const handleDelete = async (id) => {
        if (!window.confirm('Are you sure you want to delete this post?')) return;
        try {
            const res = await fetch(`${API_URL}/api/posts/${id}`, {
                method: 'DELETE',
                headers: authHeaders
            });
            if (res.ok) setPosts(prev => prev.filter(p => p.id !== id));
        } catch (err) {
            console.error(err);
        }
    };

    const toggleCommentBox = (id) => {
        if (activeCommentBox === id) {
            setActiveCommentBox(null);
        } else {
            setActiveCommentBox(id);
            setCommentInput('');
        }
    };

    const submitComment = async (id) => {
        const text = commentInput.trim();
        if (!text) return;
        try {
            const res = await fetch(`${API_URL}/api/posts/${id}/comments`, {
                method: 'POST',
                headers: { ...authHeaders, 'Content-Type': 'application/json' },
                body: JSON.stringify({ text })
            });
            const data = await parseResponse(res);
            if (res.ok) {
                replacePost(data);
                setCommentInput('');
            }
        } catch (err) {
            console.error(err);
        }
    };

    // Link to my own profile for my posts, otherwise to the other user's page
    const profileLink = (userId) => (userId === user?.id ? '/profile' : `/user/${userId}`);

    return (
        <div className="posts-container">
            {/* Create a post */}
            <div style={createBoxStyle}>
                <input
                    type="file"
                    accept="image/*"
                    ref={fileRef}
                    onChange={handlePickFile}
                    style={{ display: 'none' }}
                />
                {preview && (
                    <img
                        src={preview}
                        alt="Preview"
                        style={{ display: 'block', maxWidth: '100%', maxHeight: '260px', borderRadius: '8px', marginBottom: '10px' }}
                    />
                )}
                <input
                    type="text"
                    placeholder="Write a caption..."
                    value={caption}
                    onChange={(e) => setCaption(e.target.value)}
                    maxLength={500}
                    style={{ width: '100%', boxSizing: 'border-box', padding: '10px', border: '1px solid #dbdbdb', borderRadius: '6px', marginBottom: '10px' }}
                />
                <div style={{ display: 'flex', gap: '10px' }}>
                    <button
                        type="button"
                        onClick={() => fileRef.current && fileRef.current.click()}
                        style={{ ...smallBtnStyle, background: '#efefef', color: '#262626' }}
                    >
                        <FontAwesomeIcon icon={faImage} /> {file ? 'Change photo' : 'Choose photo'}
                    </button>
                    <button
                        type="button"
                        onClick={handleShare}
                        disabled={!file || posting}
                        style={{ ...smallBtnStyle, background: '#0095f6', color: '#fff', opacity: !file || posting ? 0.5 : 1 }}
                    >
                        {posting ? 'Sharing…' : 'Share'}
                    </button>
                </div>
            </div>

            {loadError && (
                <p style={{ textAlign: 'center', color: '#c0392b' }}>{loadError}</p>
            )}

            {loaded && !loadError && posts.length === 0 && (
                <div style={{ textAlign: 'center', color: '#8e8e8e', marginTop: '50px' }}>
                    <h3>No posts yet</h3>
                    <p>Be the first to share a photo!</p>
                </div>
            )}

            {posts.map((post) => (
                <div className="post-card" key={post.id}>
                    <div className="post-header">
                        <div className="user-info">
                            <Link to={profileLink(post.userId)}>
                                <img
                                    className="user-avatar"
                                    src={fileSrc(post.avatar)}
                                    alt="Avatar"
                                    onError={(e) => { e.target.src = DEFAULT_AVATAR; }}
                                />
                            </Link>
                            <p className="username">
                                <Link to={profileLink(post.userId)} style={{ color: 'inherit', textDecoration: 'none' }}>
                                    {post.username}
                                </Link>
                            </p>
                        </div>
                        {post.userId === user?.id && (
                            <button className="delete-btn" onClick={() => handleDelete(post.id)}>
                                <FontAwesomeIcon icon={faTrash} />
                            </button>
                        )}
                    </div>

                    <div className="post-image-container">
                        <img className="post-image" src={fileSrc(post.image)} alt="Post" />
                    </div>

                    <div className="post-actions">
                        <span
                            onClick={() => handleLike(post.id)}
                            className={`action-icon ${post.liked ? 'liked' : ''}`}
                        >
                            <FontAwesomeIcon icon={faHeart} /> {post.likeCount} Likes
                        </span>
                        <span onClick={() => toggleCommentBox(post.id)} className="action-icon">
                            <FontAwesomeIcon icon={faComment} /> {post.comments.length} Comments
                        </span>
                    </div>

                    <div className="post-content">
                        {post.caption && (
                            <h5 className="post-description">
                                <span style={{ fontWeight: 'bold', marginRight: '8px' }}>{post.username}</span>
                                {post.caption}
                            </h5>
                        )}
                        <p className="post-created">{formatDate(post.timestamp)}</p>

                        {post.comments.length > 0 && (
                            <div className="comments-section">
                                {post.comments.map((c) => (
                                    <div key={c.id} className="comment-row">
                                        <p className="comment-text">
                                            <strong>{c.username}: </strong> {c.text}
                                        </p>
                                    </div>
                                ))}
                            </div>
                        )}

                        {activeCommentBox === post.id && (
                            <div className="comment-input-area">
                                <input
                                    type="text"
                                    placeholder="Add a comment..."
                                    value={commentInput}
                                    onChange={(e) => setCommentInput(e.target.value)}
                                    onKeyDown={(e) => e.key === 'Enter' && submitComment(post.id)}
                                    autoFocus
                                />
                                <button onClick={() => submitComment(post.id)}>
                                    <FontAwesomeIcon icon={faPaperPlane} />
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            ))}
        </div>
    );
};

export default Posts;
