/**
 * AR TV Player v8.0.0 — Panel, Build Target & Privacy Configuration
 * src/config/panelConfig.js
 *
 * ZERO hardcoded secrets in client bundle. Per-device authentication uses
 * a server-issued X-Device-Token returned by sync_device.
 * ZERO hardcoded prices in client code — prices are fetched from admin-panel/api.php?action=config.
 */

export const APP_VERSION = '8.0.0';

export const DEFAULT_PANEL_API_URL = 'https://ar-stream-player.com/admin-panel/api.php';

export const PRIVACY_POLICY_URL = '[[PRIVACY_POLICY_URL]]';
export const WEBSITE_URL = 'https://ar-stream-player.com';

// Single compile-time build target flag injected by vite.config.js (BUILD_TARGET === 'tv')
export const IS_TV_BUILD = typeof __IS_TV_BUILD__ !== 'undefined' ? Boolean(__IS_TV_BUILD__) : false;
