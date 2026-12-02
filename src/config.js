export const API_URL = (process.env.REACT_APP_API_URL || '').replace(/\/$/, '');

// Safely parse a response so an empty body never crashes the app
export const parseResponse = async (res) => {
    const text = await res.text();
    if (!text) return {};
    try {
        return JSON.parse(text);
    } catch {
        return {};
    }
};
