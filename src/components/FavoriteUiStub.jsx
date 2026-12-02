/**
 * AR TV Player — Smart TV Build Stub (No Favorites UI, No Heart Icon, No Cloud Sync)
 * src/components/FavoriteUiStub.jsx
 *
 * Aliased as @favorite-ui when BUILD_TARGET=tv so zero favorites UI or cloud sync
 * code enters dist-tv, while preserving ar_stream_favorites_v1 storage untouched.
 */

export const FAVORITES_ENABLED = false;
export function HomeFavoritesHeaderButton() { return null; }
export function SidebarFavoritesButton() { return null; }
export function CardFavoriteHeartButton() { return null; }
