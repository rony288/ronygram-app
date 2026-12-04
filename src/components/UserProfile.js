import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { API_URL, parseResponse } from '../config';

const DEFAULT_AVATAR =
    'data:image/svg+xml;utf8,' +
    encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="150" height="150"><circle cx="75" cy="75" r="75" fill="#bbb"/></svg>'
    );

const fileSrc = (path) => {
    if (!path) return DEFAULT_AVATAR;
    if (path.startsWith('http') || path.startsWith('data:')) return path;
    return `${API_URL}${path}`;
};

const UserProfile = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const { token } = useAuth();

    const [profile, setProfile] = useState(null);
    const [posts, setPosts] = useState([]);
    const [error, setError] = useState('');

    useEffect(() => {
        if (!token) return;
        const headers = { Authorization: `Bearer ${token}` };

        const load = async () => {
            try {
                const [pRes, postsRes] = await Promise.all([
                    fetch(`${API_URL}/api/users/${id}`, { headers }),
                    fetch(`${API_URL}/api/users/${id}/posts`, { headers })
                ]);
                const pData = await parseResponse(pRes);
                if (!pRes.ok) throw new Error(pData.error || `Could not load profile (${pRes.status})`);
                const postsData = await parseResponse(postsRes);
                setProfile(pData);
                setPosts(Array.isArray(postsData) ? postsData : []);
                setError('');
            } catch (err) {
                setError(err.message);
            }
        };
        load();
    }, [id, token]);

    if (error) {
        return <p style={{ textAlign: 'center', marginTop: '60px', color: '#c0392b' }}>{error}</p>;
    }
    if (!profile) {
        return <p style={{ textAlign: 'center', marginTop: '60px', color: '#8e8e8e' }}>Loading…</p>;
    }

    return (
        <div style={{ maxWidth: '935px', margin: '0 auto', padding: '20px' }}>
            <div style={{ display: 'flex', gap: '40px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '30px' }}>
                <img
                    src={fileSrc(profile.avatar)}
                    alt={profile.username}
                    onError={(e) => { e.target.src = DEFAULT_AVATAR; }}
                    style={{ width: '150px', height: '150px', borderRadius: '50%', objectFit: 'cover' }}
                />
                <div>
                    <h2 style={{ margin: '0 0 10px' }}>{profile.username}</h2>
                    <p style={{ margin: '0 0 10px' }}><strong>{profile.postCount}</strong> posts</p>
                    <p style={{ margin: '0 0 14px' }}>{profile.bio || 'No bio yet.'}</p>
                    <button
                        onClick={() => navigate(`/chat/${profile.id}`)}
                        style={{ background: '#0095f6', color: '#fff', border: 'none', borderRadius: '6px', padding: '8px 18px', fontWeight: 600, cursor: 'pointer' }}
                    >
                        Message
                    </button>
                </div>
            </div>

            {posts.length === 0 ? (
                <p style={{ textAlign: 'center', color: '#8e8e8e' }}>No posts yet.</p>
            ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '6px' }}>
                    {posts.map(p => (
                        <div key={p.id} style={{ position: 'relative', aspectRatio: '1 / 1', overflow: 'hidden', background: '#eee' }}>
                            <img
                                src={fileSrc(p.image)}
                                alt="Post"
                                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                            />
                            <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: '6px 8px', background: 'rgba(0,0,0,0.55)', color: '#fff', fontSize: '13px' }}>
                                ♥ {p.likeCount} · 💬 {p.comments.length}
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};

export default UserProfile;
