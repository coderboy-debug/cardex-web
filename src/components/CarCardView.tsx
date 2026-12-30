'use client';

import { useState } from 'react';
import { Trash2, Sparkles, Calendar, Car, MapPin, Heart } from 'lucide-react';
import type { CarCard, Rarity } from '@/lib/supabase';

const RARITY_STYLES: Record<Rarity, { border: string; badge: string; glow: string }> = {
  Common: {
    border: 'border-zinc-800',
    badge: 'bg-zinc-800 text-zinc-200',
    glow: '',
  },
  Rare: {
    border: 'border-zinc-600',
    badge: 'bg-zinc-700 text-white border border-zinc-500',
    glow: '',
  },
  Epic: {
    border: 'border-zinc-400',
    badge: 'bg-zinc-200 text-black font-semibold',
    glow: 'shadow-[0_0_20px_rgba(255,255,255,0.1)]',
  },
  Legendary: {
    border: 'border-white',
    badge: 'bg-white text-black font-bold',
    glow: 'shadow-[0_0_28px_rgba(255,255,255,0.28)]',
  },
};

interface CarCardViewProps {
  card: CarCard;
  isOwner?: boolean;
  onDelete?: (id: string) => void;
  onLike?: (card: CarCard) => void;
}

export function CarCardView({ card, isOwner, onDelete, onLike }: CarCardViewProps) {
  const style = RARITY_STYLES[card.rarity] ?? RARITY_STYLES.Common;
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const [likedLocal, setLikedLocal] = useState(false);

  function handlePointerMove(e: React.PointerEvent<HTMLElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ x: -py * 8, y: px * 8 });
  }

  function handlePointerLeave() {
    setTilt({ x: 0, y: 0 });
  }

  return (
    <article
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      style={{
        transform: `perspective(800px) rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)`,
      }}
      className={`group relative overflow-hidden rounded-2xl border bg-zinc-950 transition-transform duration-200 ease-out active:scale-[0.98] ${style.border} ${style.glow}`}
    >
      {/* Subtiler Holo-Glanz für Epic & Legendary */}
      {(card.rarity === 'Epic' || card.rarity === 'Legendary') && (
        <div
          className="pointer-events-none absolute inset-0 z-10 opacity-20 mix-blend-overlay transition-opacity duration-300 group-hover:opacity-40"
          style={{
            background:
              'linear-gradient(125deg, transparent 20%, rgba(255,255,255,0.8) 50%, transparent 80%)',
          }}
        />
      )}

      {/* Bild */}
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-black">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={card.image_url}
          alt={`${card.brand} ${card.model}`}
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black via-transparent to-black/30" />

        {/* Rarity Badge */}
        <span
          className={`absolute left-3 top-3 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs backdrop-blur-md ${style.badge}`}
        >
          <Sparkles className="h-3 w-3" />
          {card.rarity}
        </span>

        {/* Status Badge */}
        {card.is_private && (
          <span className="absolute left-3 top-10 rounded-full border border-zinc-600 bg-black/90 px-2.5 py-0.5 text-[11px] font-bold text-zinc-200">
            Privat
          </span>
        )}
        {!card.is_private && card.status === 'pending' && (
          <span className="absolute left-3 top-10 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-black">
            Wird überprüft
          </span>
        )}
        {!card.is_private && card.status === 'rejected' && (
          <span className="absolute left-3 top-10 rounded-full border border-zinc-600 bg-black/90 px-2.5 py-0.5 text-[11px] font-bold text-zinc-300">
            Abgelehnt
          </span>
        )}

        {/* Delete Button */}
        {isOwner && onDelete && (
          <button
            type="button"
            onClick={() => onDelete(card.id)}
            aria-label="Karte löschen"
            className="absolute right-3 top-3 z-20 rounded-full bg-black/70 p-2 text-zinc-300 backdrop-blur-md transition hover:bg-white hover:text-black"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}

        {/* Titel unten im Bild */}
        <div className="absolute bottom-2.5 left-3 right-3">
          <p className="text-xs font-medium uppercase tracking-wider text-zinc-300">
            {card.brand}
          </p>
          <h3 className="truncate text-lg font-bold text-white">{card.model}</h3>
        </div>
      </div>

      {/* Infos */}
      <div className="space-y-2.5 p-3.5">
        <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
          {card.year && (
            <span className="inline-flex items-center gap-1 rounded-md bg-zinc-900 px-2 py-0.5">
              <Calendar className="h-3 w-3 text-zinc-400" />
              {card.year}
            </span>
          )}
          {card.body_type && (
            <span className="inline-flex items-center gap-1 rounded-md bg-zinc-900 px-2 py-0.5">
              <Car className="h-3 w-3 text-zinc-400" />
              {card.body_type}
            </span>
          )}
          {card.location && (
            <span className="inline-flex items-center gap-1 rounded-md bg-zinc-900 px-2 py-0.5">
              <MapPin className="h-3 w-3 text-zinc-400" />
              {card.location}
            </span>
          )}
        </div>

        {card.fun_fact && (
          <p className="line-clamp-2 text-xs leading-relaxed text-zinc-300">
            {card.fun_fact}
          </p>
        )}

        <div className="flex items-center justify-between border-t border-zinc-900 pt-2 text-[11px] text-zinc-500">
          <span>Spotter: @{card.spotter_name}</span>
          <div className="flex items-center gap-3">
            {onLike && (
              <button
                type="button"
                onClick={() => {
                  if (!likedLocal) {
                    setLikedLocal(true);
                    onLike(card);
                  }
                }}
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 transition-all active:scale-90 ${
                  likedLocal ? 'bg-white text-black font-bold' : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Heart className={`h-3.5 w-3.5 ${likedLocal ? 'fill-black' : ''}`} />
                {card.likes_count + (likedLocal ? 1 : 0)}
              </button>
            )}
            <span>{new Date(card.created_at).toLocaleDateString('de-DE')}</span>
          </div>
        </div>
      </div>
    </article>
  );
}
