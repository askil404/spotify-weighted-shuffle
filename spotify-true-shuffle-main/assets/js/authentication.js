// Get your own Spotify Client ID at https://developer.spotify.com/
const AUTH_CLIENT_ID = '0e188cfad9f3470ca424b84c2dc532df';
const AUTH_MAX_RECENT_CONNECTION_AGE = 1000 * 60 * 60 * 24 * 7; // 7 days
const AUTH_APPLICATION_SCOPES = [
    'playlist-modify-public',
    'playlist-modify-private',
    'playlist-read-private',
    'playlist-read-collaborative',
    'user-modify-playback-state',
    'user-library-read',
    'user-read-playback-state',
];

/**
 * Returns whether this device connected to Spotify recently or not.
 * @returns {Boolean}
 */
function auth_has_recently_connected() {
    const last_connection_at = localStorage.getItem('last_connection_at');
    return last_connection_at && parseInt(last_connection_at) > Date.now() - AUTH_MAX_RECENT_CONNECTION_AGE;
}

/**
 * Generates and returns an authentication integrity hash that is valid for up to specified "expiry" seconds.
 *
 * @param {Number} expiry
 * @returns {String}
 */
function auth_get_hash(expiry = 60) {
    const hash = random_string(20);
    localStorage.setItem('auth_hash', btoa(`${hash}:${Date.now() + 1000 * expiry}`));
    log('AUTHENTICATION', `Generated Authentication Hash: ${hash}`);
    return hash;
}

// Helper: base64url encode an ArrayBuffer
function _base64urlencode(buffer) {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// Helper: SHA-256 hash for PKCE
async function _sha256(plain) {
    const encoder = new TextEncoder();
    const data = encoder.encode(plain);
    return await crypto.subtle.digest('SHA-256', data);
}

// Generate a code verifier (random string)
function auth_generate_code_verifier() {
    // use existing utility to generate a hex string of reasonable length
    return random_string(96);
}

// Generate a code challenge from verifier
async function auth_get_code_challenge(verifier) {
    const hashed = await _sha256(verifier);
    return _base64urlencode(hashed);
}

/**
 * Validates the provided integrity hash against a stored hash and returns a boolean specifying whether the hash is valid.
 *
 * @param {String} hash
 * @returns {Boolean}
 */
function auth_validate_hash(hash) {
    const raw = localStorage.getItem('auth_hash');
    if (typeof raw == 'string') {
        const [integrity, expiry] = atob(raw).split(':');
        return hash === integrity && parseInt(expiry) > Date.now();
    }
    return false;
}

/**
 * Stores the provided Spotify access token and expiry timestamp in local storage.
 *
 * @param {String} token
 * @param {Number} expiry
 */
function auth_set_access_token(token, expiry) {
    localStorage.setItem('access_token', btoa(`${token}:${expiry.toString()}`));
    log('AUTHENTICATION', `Stored Spotify Access Token: [REDACTED] Expires: ${new Date(expiry).toLocaleString()}`);
}

let _auth_access_token_cache;
/**
 * Retrieves a valid Spotify access token from local storage.
 *
 * @returns {String=}
 */
function auth_get_access_token() {
    // Check if the access token is cached
    if (_auth_access_token_cache) return _auth_access_token_cache;

    // Check if the access token is stored in local storage
    const raw = localStorage.getItem('access_token');
    if (typeof raw == 'string') {
        const [token, expiry] = atob(raw).split(':');
        _auth_access_token_cache = parseInt(expiry) > Date.now() ? token : undefined;
        return _auth_access_token_cache;
    }
}

/**
 * Step 1: Redirects the user to the Spotify OAuth page to connect their account with the application.
 */
function auth_connect_spotify() {
    // Build the required parameters for the Spotify OAuth page
    const integrity = auth_get_hash(60);
    const callback_uri = encodeURIComponent(location.origin + location.pathname);
    const scopes = encodeURIComponent(AUTH_APPLICATION_SCOPES);

    // Update the UI to show the user that they are connecting
    ui_render_connect_button('Connecting...', false);
    log('AUTHENTICATION', `Redirecting to Spotify OAuth Page: ${callback_uri}`);

    // Prepare PKCE (Authorization Code flow with PKCE)
    const verifier = auth_generate_code_verifier();
    auth_store_code_verifier(verifier);

    auth_get_code_challenge(verifier).then((challenge) => {
        // Redirect the user to the Spotify OAuth page using response_type=code
        location.href = `https://accounts.spotify.com/authorize?client_id=${AUTH_CLIENT_ID}&response_type=code&redirect_uri=${callback_uri}&state=${integrity}&scope=${scopes}&code_challenge_method=S256&code_challenge=${encodeURIComponent(challenge)}`;
    });
}

function auth_store_code_verifier(verifier) {
    try {
        localStorage.setItem('sp_code_verifier', verifier);
    } catch (err) {
        log('AUTHENTICATION', 'Failed to persist code verifier');
    }
}

function auth_retrieve_code_verifier() {
    try {
        const v = localStorage.getItem('sp_code_verifier');
        localStorage.removeItem('sp_code_verifier');
        return v;
    } catch (err) {
        return null;
    }
}

/**
 * Step 2: Parses the hash parameters from the Spotify OAuth page and attempts to connect the user's account with the application.
 */
function auth_parse_connection_parameters() {
    // If implicit grant returned a hash (legacy), handle it first
    if (location.hash && location.hash.includes('#access_token=')) {
        const parameters = {};
        location.hash
            .substring(1)
            .split('&')
            .forEach((chunk) => {
                const [key, value] = chunk.split('=');
                if (key && value) parameters[key] = decodeURIComponent(value);
            });

        const { state, access_token, expires_in } = parameters;
        if (typeof state !== 'string' || typeof access_token !== 'string' || typeof expires_in !== 'string' || isNaN(+expires_in))
            return (location.hash = '');
        if (!auth_validate_hash(state)) return (location.hash = '');
        auth_set_access_token(access_token, Date.now() + parseInt(expires_in) * 1000);
        localStorage.setItem('last_connection_at', Date.now().toString());
        location.hash = '';
        return;
    }

    // Otherwise check for authorization code (PKCE flow)
    if (location.search && location.search.includes('code=')) {
        const params = new URLSearchParams(location.search);
        const code = params.get('code');
        const state = params.get('state');

        if (!code || !state) return (location.search = '');
        if (!auth_validate_hash(state)) return (location.search = '');

        // Exchange the authorization code for an access token
        const verifier = auth_retrieve_code_verifier();
        if (!verifier) return (location.search = '');

        const redirect_uri = location.origin + location.pathname;
        auth_exchange_code_for_token(code, verifier, redirect_uri)
            .then(({ access_token, expires_in }) => {
                auth_set_access_token(access_token, Date.now() + parseInt(expires_in) * 1000);
                localStorage.setItem('last_connection_at', Date.now().toString());
                location.search = '';
            })
            .catch((err) => {
                log('AUTHENTICATION', `Token exchange failed: ${err}`);
                location.search = '';
            });
    }
}

// Exchanges authorization code for access token using PKCE
async function auth_exchange_code_for_token(code, verifier, redirect_uri) {
    const body = new URLSearchParams();
    body.append('grant_type', 'authorization_code');
    body.append('code', code);
    body.append('redirect_uri', redirect_uri);
    body.append('client_id', AUTH_CLIENT_ID);
    body.append('code_verifier', verifier);

    const response = await fetch('https://accounts.spotify.com/api/token', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: body.toString(),
    });

    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
}
