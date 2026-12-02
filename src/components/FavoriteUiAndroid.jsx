/**
 * AR TV Player — Favorites UI Components (Android APK build only)
 * src/components/FavoriteUiAndroid.jsx
 */

import React from 'react';
import { Heart } from 'lucide-react';
import { saveCloudFavorites, fetchCloudFavorites } from '../lib/cloudFavorites';

export const FAVORITES_ENABLED = true;
export { saveCloudFavorites, fetchCloudFavorites };

export function HomeFavoritesHeaderButton({ onOpenFavorites, className }) {
  return (
    <button
      type="button"
      onClick={onOpenFavorites}
      className={className}
      title="المفضلة"
    >
      <Heart className="w-4 h-4 sm:w-5 sm:h-5" />
    </button>
  );
}

export function SidebarFavoritesButton({ isSelected, count, isDark, onSelect }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`tv-focusable shrink-0 min-h-[36px] w-full py-1.5 px-2.5 rounded-xl text-xs font-bold leading-snug flex items-center justify-between gap-1.5 transition ${
        isSelected
          ? 'border-2 border-amber-400 bg-gradient-to-l from-orange-600 to-amber-500 text-slate-950 font-black shadow-[0_0_20px_rgba(249,115,22,0.65)]'
          : isDark
          ? 'bg-[#16080f] border border-white/10 text-slate-100 hover:bg-[#2a0f1c] hover:border-amber-400/50 hover:text-white'
          : 'bg-white/90 border border-orange-200 text-slate-800 hover:bg-orange-100 hover:text-slate-950'
      }`}
    >
      <span className="truncate">Favorites</span>
      <span
        className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono font-bold shrink-0 ${
          isSelected ? 'bg-black/25 text-slate-950' : 'bg-black/45 text-amber-300'
        }`}
      >
        {count}
      </span>
    </button>
  );
}

export function CardFavoriteHeartButton({ isFav, variant = 'poster', onToggle }) {
  if (variant === 'live') {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggle?.();
        }}
        className="p-1.5 rounded-lg bg-black/50 hover:bg-black/80 transition shrink-0"
        title="المفضلة"
      >
        <Heart className={`w-3.5 h-3.5 ${isFav ? 'fill-amber-400 text-amber-400' : 'text-white/55'}`} />
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onToggle?.();
      }}
      className="absolute top-1.5 right-1.5 p-1 rounded-md bg-black/65 hover:bg-black/90 transition"
      title="المفضلة"
    >
      <Heart className={`w-3 h-3 ${isFav ? 'fill-amber-400 text-amber-400' : 'text-white/80'}`} />
    </button>
  );
}
