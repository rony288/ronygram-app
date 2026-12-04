import React from 'react';
import './Navigation.css';
import { Link, useNavigate } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faHouse, faMagnifyingGlass, faUser, faGear, faComment, faRightFromBracket } from '@fortawesome/free-solid-svg-icons';
import { useAuth } from '../context/AuthContext';
import { API_URL } from '../config';

// Built-in gray circle, so no external image is needed
const DEFAULT_AVATAR =
    'data:image/svg+xml;utf8,' +
    encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="45" height="45"><circle cx="22.5" cy="22.5" r="22.5" fill="#bbb"/></svg>'
    );

// Uploaded avatars come back as "/uploads/xyz.png", so point them at the backend
const avatarUrl = (avatar) => {
    if (!avatar) return DEFAULT_AVATAR;
    if (avatar.startsWith('http') || avatar.startsWith('data:')) return avatar;
    return `${API_URL}${avatar}`;
};

const Navigation = () => {
    const { user, logout } = useAuth();
    const navigate = useNavigate();
    const [dropdownVisible, setDropdownVisible] = React.useState(false);

    const toggleDropdown = () => setDropdownVisible(v => !v);
    const closeDropdown = () => setDropdownVisible(false);

    const handleLogout = () => {
        closeDropdown();
        logout();
        navigate('/');
    };

    return (
        <nav className="navbar-spider">
            <div className="navbar-brand-spider">
                <span id="nav-title"><b>RONY</b>GRAM</span>
            </div>
            <div className="navbar-toggle">
                <span>{user?.username}</span>
                <img
                    className="img-nav"
                    src={avatarUrl(user?.avatar)}
                    alt="User"
                    onClick={toggleDropdown}
                    onError={(e) => { e.target.src = DEFAULT_AVATAR; }}
                />

                <div className={dropdownVisible ? 'dropdown-menu show' : 'dropdown-menu'}>
                    <Link to="/home" onClick={closeDropdown}>
                        <FontAwesomeIcon icon={faHouse} style={{ marginRight: '5px' }} /> Home
                    </Link>
                    <Link to="/explore" onClick={closeDropdown}>
                        <FontAwesomeIcon icon={faMagnifyingGlass} style={{ marginRight: '5px' }} /> Explore
                    </Link>
                    <Link to="/profile" onClick={closeDropdown}>
                        <FontAwesomeIcon icon={faUser} style={{ marginRight: '5px' }} /> Profile
                    </Link>
                    <Link to="/settings" onClick={closeDropdown}>
                        <FontAwesomeIcon icon={faGear} style={{ marginRight: '5px' }} /> Settings
                    </Link>
                    <Link to="/chat" onClick={closeDropdown}>
                        <FontAwesomeIcon icon={faComment} style={{ marginRight: '5px' }} /> Chat
                    </Link>
                    <button className="nav-logout-btn" onClick={handleLogout}>
                        <FontAwesomeIcon icon={faRightFromBracket} style={{ marginRight: '5px' }} /> Logout
                    </button>
                </div>
            </div>
        </nav>
    );
};

export default Navigation;
