'use client';

import { useEffect, useState, useCallback } from 'react';
import {
  Camera,
  Compass,
  Warehouse,
  LogOut,
  Upload,
  Loader2,
  User,
  ShieldCheck,
  Check,
  X,
} from 'lucide-react';
import { supabase, isAdminUser, type CarCard, type Rarity } from '@/lib/supabase';
import { CarCardView } from '@/components/CarCardView';
import type { User as SupabaseUser } from '@supabase/supabase-js';

type Tab = 'explore' | 'scan' | 'garage' | 'admin';

const VEHICLE_CLASSES = new Set(['car', 'truck', 'bus', 'motorcycle']);

async function detectAndCropCar(dataUrl: string): Promise<Blob> {
  const img = new Image();
  img.src = dataUrl;
  await new Promise((resolve, reject) => {
    img.onload = resolve;
    img.onerror = reject;
  });

  let cropBox: [number, number, number, number] | null = null;

  try {
    await import('@tensorflow/tfjs');
    const cocoSsd = await import('@tensorflow-models/coco-ssd');
    const model = await cocoSsd.load();
    const predictions = await model.detect(img);
    const vehicle = predictions
      .filter((p) => VEHICLE_CLASSES.has(p.class))
      .sort((a, b) => b.score - a.score)[0];

    if (vehicle) {
      cropBox = vehicle.bbox; // [x, y, width, height] in Pixeln
    }
  } catch {
    // Fallback: Originalbild verwenden, falls Modell nicht geladen werden konnte
  }

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;

  if (!cropBox) {
    canvas.width = img.width;
    canvas.height = img.height;
    ctx.drawImage(img, 0, 0);
  } else {
    const [x, y, w, h] = cropBox;
    const sx = Math.max(0, x);
    const sy = Math.max(0, y);
    const sw = Math.min(img.width - sx, Math.max(50, w));
    const sh = Math.min(img.height - sy, Math.max(50, h));

    canvas.width = sw;
    canvas.height = sh;
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
  }

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob!), 'image/jpeg', 0.9);
  });
}

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<Tab>('explore');
  const [user, setUser] = useState<SupabaseUser | null>(null);
  const [cards, setCards] = useState<CarCard[]>([]);
  const [loadingCards, setLoadingCards] = useState(true);
  const [rarityFilter, setRarityFilter] = useState<Rarity | 'All'>('All');

  // Auth State
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [password, setPassword] = useState('');
  const [spotterName, setSpotterName] = useState('');
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [showPwaHint, setShowPwaHint] = useState(true);

  // Scan State
  const [imagePreview, setImagePreview] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [scanError, setScanError] = useState('');
  const [scanSuccess, setScanSuccess] = useState('');

  // Admin Edit State (pro Card-ID)
  const [adminEdits, setAdminEdits] = useState<
    Record<
      string,
      { brand: string; model: string; year: string; bodyType: string; rarity: Rarity; funFact: string }
    >
  >({});

  const isAdmin = isAdminUser(user?.email);

  const fetchCards = useCallback(async () => {
    setLoadingCards(true);
    const { data, error } = await supabase
      .from('car_cards')
      .select('*')
      .order('created_at', { ascending: false });

    if (!error && data) {
      setCards(data as CarCard[]);
    }
    setLoadingCards(false);
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.matchMedia('(display-mode: standalone)').matches) {
      setShowPwaHint(false);
    }

    supabase.auth.getUser().then(({ data }) => {
      setUser(data.user ?? null);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });

    fetchCards();
    return () => listener.subscription.unsubscribe();
  }, [fetchCards]);

  async function handleAuth(e: React.FormEvent) {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);

    const cleanName = spotterName.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
    if (!cleanName) {
      setAuthError('Bitte gib einen gültigen Spotter-Namen ein (nur Buchstaben/Zahlen).');
      setAuthLoading(false);
      return;
    }
    const pseudoEmail = `${cleanName}@cardex.app`;

    if (authMode === 'register') {
      const { error } = await supabase.auth.signUp({
        email: pseudoEmail,
        password,
        options: {
          data: { spotter_name: spotterName.trim() },
        },
      });
      if (error) setAuthError(error.message);
    } else {
      const { error } = await supabase.auth.signInWithPassword({
        email: pseudoEmail,
        password,
      });
      if (error) setAuthError(error.message);
    }
    setAuthLoading(false);
  }

  async function handleLogout() {
    await supabase.auth.signOut();
    if (activeTab === 'admin') setActiveTab('explore');
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setScanError('');
    setScanSuccess('');

    const reader = new FileReader();
    reader.onload = () => {
      setImagePreview(reader.result as string);
    };
    reader.readAsDataURL(file);
  }

  async function handleCropAndSubmit() {
    if (!user || !imagePreview) return;
    setSubmitting(true);
    setScanError('');
    setScanSuccess('');

    try {
      // 1. Open-Source TensorFlow.js KI erkennt das Auto & schneidet es zu
      const croppedBlob = await detectAndCropCar(imagePreview);

      // 2. Zugeschnittenes Bild in Supabase Storage hochladen
      const filePath = `${user.id}/${Date.now()}.jpg`;
      const { error: uploadError } = await supabase.storage
        .from('car-images')
        .upload(filePath, croppedBlob, { contentType: 'image/jpeg' });

      if (uploadError) {
        setScanError(`Upload-Fehler: ${uploadError.message}`);
        setSubmitting(false);
        return;
      }

      const { data: publicUrlData } = supabase.storage
        .from('car-images')
        .getPublicUrl(filePath);

      const displayName =
        (user.user_metadata?.spotter_name as string) ||
        user.email?.split('@')[0] ||
        'Spotter';

      // 3. Mit Status "pending" (Wird überprüft) speichern
      const { error: insertError } = await supabase.from('car_cards').insert({
        user_id: user.id,
        spotter_name: displayName,
        brand: 'Wird überprüft',
        model: 'Neuer Spot',
        rarity: 'Common',
        status: 'pending',
        image_url: publicUrlData.publicUrl,
      });

      if (insertError) {
        setScanError(`Speicher-Fehler: ${insertError.message}`);
      } else {
        setImagePreview('');
        setScanSuccess('Auto ausgeschnitten & hochgeladen! Status: Wird vom Admin überprüft.');
        await fetchCards();
      }
    } catch {
      setScanError('Fehler beim Verarbeiten des Bildes.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteCard(id: string) {
    const { error } = await supabase.from('car_cards').delete().eq('id', id);
    if (!error) {
      setCards((prev) => prev.filter((c) => c.id !== id));
    }
  }

  function updateAdminField(id: string, field: string, value: string) {
    setAdminEdits((prev) => {
      const current = prev[id] ?? {
        brand: '',
        model: '',
        year: '',
        bodyType: '',
        rarity: 'Common' as Rarity,
        funFact: '',
      };
      return { ...prev, [id]: { ...current, [field]: value } };
    });
  }

  async function handleAdminDecision(id: string, decision: 'approved' | 'rejected') {
    const edit = adminEdits[id];
    const updatePayload =
      decision === 'approved'
        ? {
            status: 'approved',
            brand: edit?.brand?.trim() || 'Unbekannt',
            model: edit?.model?.trim() || 'Modell',
            year: edit?.year?.trim() || null,
            body_type: edit?.bodyType?.trim() || null,
            rarity: edit?.rarity || 'Common',
            fun_fact: edit?.funFact?.trim() || null,
          }
        : { status: 'rejected' };

    const { error } = await supabase.from('car_cards').update(updatePayload).eq('id', id);
    if (!error) {
      await fetchCards();
    }
  }

  const approvedCards = cards.filter((c) => c.status === 'approved');
  const myCards = cards.filter((c) => c.user_id === user?.id);
  const pendingCards = cards.filter((c) => c.status === 'pending');

  const displayedCards = (activeTab === 'garage' ? myCards : approvedCards).filter(
    (c) => rarityFilter === 'All' || c.rarity === rarityFilter
  );

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col bg-black pb-24 text-white">
      {/* Header */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-zinc-800 bg-black/90 px-4 py-3.5 backdrop-blur-lg">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white text-sm font-black text-black">
            C
          </span>
          <h1 className="text-lg font-bold tracking-tight text-white">CarDex</h1>
          {isAdmin && (
            <span className="rounded-full border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[10px] font-bold text-white">
              ADMIN
            </span>
          )}
        </div>
        {user ? (
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-full border border-zinc-800 bg-zinc-950 px-3 py-1 text-xs text-zinc-300 hover:bg-zinc-900"
          >
            <LogOut className="h-3.5 w-3.5" />
            Abmelden
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setActiveTab('garage')}
            className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-semibold text-black"
          >
            <User className="h-3.5 w-3.5" />
            Login
          </button>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1 px-4 pt-4">
        {user && showPwaHint && (
          <div className="mb-4 flex items-start justify-between gap-3 rounded-2xl border border-zinc-800 bg-zinc-950 p-3.5 text-xs text-zinc-300">
            <div>
              <p className="font-bold text-white">Als iPhone-App nutzen</p>
              <p className="mt-0.5 leading-relaxed text-zinc-400">
                Tippe in Safari auf <strong>Teilen</strong> (Quadrat mit Pfeil) und dann auf{' '}
                <strong>Zum Home-Bildschirm</strong>, um CarDex als Vollbild-App zu öffnen.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowPwaHint(false)}
              className="shrink-0 rounded-lg px-2 py-1 text-zinc-400 hover:bg-zinc-900 hover:text-white"
              aria-label="Hinweis schließen"
            >
              ✕
            </button>
          </div>
        )}

        {/* ENTDECKEN & GARAGE */}
        {(activeTab === 'explore' || activeTab === 'garage') && (
          <div className="space-y-4">
            {activeTab === 'garage' && !user ? (
              <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-5">
                <h2 className="text-lg font-bold text-white">
                  {authMode === 'login' ? 'Anmelden' : 'Account erstellen'}
                </h2>
                <p className="mt-1 text-xs text-zinc-400">
                  Melde dich mit deinem Spotter-Namen an, um Autos zu spotten.
                </p>

                <form onSubmit={handleAuth} className="mt-4 space-y-3">
                  <input
                    type="text"
                    required
                    placeholder="Spotter-Name (z.B. Elias)"
                    value={spotterName}
                    onChange={(e) => setSpotterName(e.target.value)}
                    className="w-full rounded-xl border border-zinc-800 bg-black px-3.5 py-2.5 text-sm text-white outline-none focus:border-white"
                  />
                  <input
                    type="password"
                    required
                    placeholder="Passwort (min. 6 Zeichen)"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-xl border border-zinc-800 bg-black px-3.5 py-2.5 text-sm text-white outline-none focus:border-white"
                  />
                  {authError && <p className="text-xs text-zinc-300">{authError}</p>}
                  <button
                    type="submit"
                    disabled={authLoading}
                    className="w-full rounded-xl bg-white py-2.5 text-sm font-bold text-black transition hover:bg-zinc-200 disabled:opacity-50"
                  >
                    {authLoading
                      ? 'Lädt...'
                      : authMode === 'login'
                      ? 'Einloggen'
                      : 'Registrieren'}
                  </button>
                </form>

                <button
                  type="button"
                  onClick={() => setAuthMode(authMode === 'login' ? 'register' : 'login')}
                  className="mt-3 w-full text-center text-xs text-zinc-400 hover:text-white"
                >
                  {authMode === 'login'
                    ? 'Noch kein Account? Jetzt registrieren'
                    : 'Schon einen Account? Einloggen'}
                </button>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-white">
                    {activeTab === 'explore' ? 'Community-Feed' : `Meine Garage (${myCards.length})`}
                  </h2>
                  <select
                    value={rarityFilter}
                    onChange={(e) => setRarityFilter(e.target.value as Rarity | 'All')}
                    className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-xs text-zinc-300 outline-none"
                  >
                    <option value="All">Alle Seltenheiten</option>
                    <option value="Common">Common</option>
                    <option value="Rare">Rare</option>
                    <option value="Epic">Epic</option>
                    <option value="Legendary">Legendary</option>
                  </select>
                </div>

                {loadingCards ? (
                  <div className="flex justify-center py-16">
                    <Loader2 className="h-6 w-6 animate-spin text-white" />
                  </div>
                ) : displayedCards.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-zinc-800 p-8 text-center">
                    <p className="text-sm text-zinc-400">
                      Noch keine freigegebenen Autos vorhanden.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4">
                    {displayedCards.map((card) => (
                      <CarCardView
                        key={card.id}
                        card={card}
                        isOwner={user?.id === card.user_id || isAdmin}
                        onDelete={handleDeleteCard}
                      />
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* SPOTTEN / SCAN */}
        {activeTab === 'scan' && (
          <div className="space-y-4">
            <h2 className="text-base font-bold text-white">Auto spotten</h2>

            {!user ? (
              <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-5 text-center">
                <p className="text-sm text-zinc-300">
                  Bitte melde dich zuerst an, um Autos zu spotten.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab('garage')}
                  className="mt-3 rounded-xl bg-white px-4 py-2 text-xs font-bold text-black"
                >
                  Zum Login
                </button>
              </div>
            ) : (
              <>
                <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-zinc-700 bg-zinc-950 p-6 text-center transition hover:border-white">
                  {imagePreview ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={imagePreview}
                      alt="Vorschau"
                      className="max-h-56 rounded-xl object-cover"
                    />
                  ) : (
                    <>
                      <Upload className="mb-2 h-8 w-8 text-white" />
                      <span className="text-sm font-medium text-white">
                        Foto aufnehmen oder auswählen
                      </span>
                      <span className="mt-1 text-xs text-zinc-400">
                        Open-Source KI erkennt & schneidet das Auto automatisch aus
                      </span>
                    </>
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>

                {imagePreview && (
                  <button
                    type="button"
                    onClick={handleCropAndSubmit}
                    disabled={submitting}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-white py-3 text-sm font-bold text-black disabled:opacity-50"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        KI schneidet Auto aus & lädt hoch...
                      </>
                    ) : (
                      'Auto ausschneiden & einreichen'
                    )}
                  </button>
                )}

                {scanError && (
                  <p className="rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-xs text-zinc-300">
                    {scanError}
                  </p>
                )}
                {scanSuccess && (
                  <p className="rounded-xl border border-white/30 bg-zinc-950 p-3 text-xs text-white">
                    {scanSuccess}
                  </p>
                )}
              </>
            )}
          </div>
        )}

        {/* ADMIN PANEL (nur für Elias) */}
        {activeTab === 'admin' && isAdmin && (
          <div className="space-y-4">
            <h2 className="text-base font-bold text-white">
              Admin-Prüfung ({pendingCards.length} offen)
            </h2>

            {pendingCards.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-zinc-800 p-8 text-center">
                <p className="text-sm text-zinc-400">Keine offenen Einsendungen.</p>
              </div>
            ) : (
              <div className="space-y-4">
                {pendingCards.map((card) => {
                  const edit = adminEdits[card.id] ?? {
                    brand: '',
                    model: '',
                    year: '',
                    bodyType: '',
                    rarity: 'Common' as Rarity,
                    funFact: '',
                  };
                  return (
                    <div
                      key={card.id}
                      className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-950 p-4"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={card.image_url}
                        alt="Eingereichtes Auto"
                        className="aspect-[4/3] w-full rounded-xl object-cover"
                      />
                      <p className="text-xs text-zinc-400">
                        Eingereicht von <strong>@{card.spotter_name}</strong>
                      </p>

                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          placeholder="Marke (z.B. Porsche)"
                          value={edit.brand}
                          onChange={(e) => updateAdminField(card.id, 'brand', e.target.value)}
                          className="rounded-xl border border-zinc-800 bg-black px-3 py-2 text-xs text-white outline-none focus:border-white"
                        />
                        <input
                          type="text"
                          placeholder="Modell (z.B. 911 GT3)"
                          value={edit.model}
                          onChange={(e) => updateAdminField(card.id, 'model', e.target.value)}
                          className="rounded-xl border border-zinc-800 bg-black px-3 py-2 text-xs text-white outline-none focus:border-white"
                        />
                        <input
                          type="text"
                          placeholder="Baujahr"
                          value={edit.year}
                          onChange={(e) => updateAdminField(card.id, 'year', e.target.value)}
                          className="rounded-xl border border-zinc-800 bg-black px-3 py-2 text-xs text-white outline-none focus:border-white"
                        />
                        <input
                          type="text"
                          placeholder="Karosserie"
                          value={edit.bodyType}
                          onChange={(e) => updateAdminField(card.id, 'bodyType', e.target.value)}
                          className="rounded-xl border border-zinc-800 bg-black px-3 py-2 text-xs text-white outline-none focus:border-white"
                        />
                      </div>

                      <select
                        value={edit.rarity}
                        onChange={(e) => updateAdminField(card.id, 'rarity', e.target.value)}
                        className="w-full rounded-xl border border-zinc-800 bg-black px-3 py-2 text-xs text-white outline-none focus:border-white"
                      >
                        <option value="Common">Common</option>
                        <option value="Rare">Rare</option>
                        <option value="Epic">Epic</option>
                        <option value="Legendary">Legendary</option>
                      </select>

                      <textarea
                        rows={2}
                        placeholder="Fun Fact / Beschreibung"
                        value={edit.funFact}
                        onChange={(e) => updateAdminField(card.id, 'funFact', e.target.value)}
                        className="w-full rounded-xl border border-zinc-800 bg-black px-3 py-2 text-xs text-white outline-none focus:border-white"
                      />

                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleAdminDecision(card.id, 'approved')}
                          className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-white py-2.5 text-xs font-bold text-black"
                        >
                          <Check className="h-4 w-4" />
                          Approven
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAdminDecision(card.id, 'rejected')}
                          className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-black py-2.5 text-xs font-bold text-zinc-300"
                        >
                          <X className="h-4 w-4" />
                          Ablehnen
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Bottom Navigation (iPhone App-Stil, Schwarz-Weiß) */}
      <nav className="fixed bottom-0 left-1/2 z-40 flex w-full max-w-md -translate-x-1/2 items-center justify-around border-t border-zinc-800 bg-black/95 px-4 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] backdrop-blur-lg">
        <button
          type="button"
          onClick={() => setActiveTab('explore')}
          className={`flex flex-col items-center gap-1 text-xs ${
            activeTab === 'explore' ? 'text-white font-semibold' : 'text-zinc-500'
          }`}
        >
          <Compass className="h-5 w-5" />
          Entdecken
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('scan')}
          className="flex -translate-y-3 flex-col items-center justify-center rounded-full bg-white p-3.5 text-black shadow-lg shadow-white/10"
          aria-label="Auto spotten"
        >
          <Camera className="h-6 w-6" />
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('garage')}
          className={`flex flex-col items-center gap-1 text-xs ${
            activeTab === 'garage' ? 'text-white font-semibold' : 'text-zinc-500'
          }`}
        >
          <Warehouse className="h-5 w-5" />
          Garage
        </button>

        {isAdmin && (
          <button
            type="button"
            onClick={() => setActiveTab('admin')}
            className={`relative flex flex-col items-center gap-1 text-xs ${
              activeTab === 'admin' ? 'text-white font-semibold' : 'text-zinc-500'
            }`}
          >
            <ShieldCheck className="h-5 w-5" />
            Admin
            {pendingCards.length > 0 && (
              <span className="absolute -right-2 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-white px-1 text-[10px] font-bold text-black">
                {pendingCards.length}
              </span>
            )}
          </button>
        )}
      </nav>
    </div>
  );
}
