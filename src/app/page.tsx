'use client';

import { useEffect, useState, useCallback } from 'react';
import { Camera, Compass, Warehouse, LogOut, Sparkles, Upload, Loader2, User } from 'lucide-react';
import { supabase, type CarCard, type Rarity } from '@/lib/supabase';
import { CarCardView } from '@/components/CarCardView';
import type { User as SupabaseUser } from '@supabase/supabase-js';

type Tab = 'explore' | 'scan' | 'garage';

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
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string>('');
  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [scanError, setScanError] = useState('');
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [year, setYear] = useState('');
  const [bodyType, setBodyType] = useState('');
  const [rarity, setRarity] = useState<Rarity>('Common');
  const [funFact, setFunFact] = useState('');
  const [hasScanned, setHasScanned] = useState(false);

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
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImageFile(file);
    setScanError('');
    setHasScanned(false);

    const reader = new FileReader();
    reader.onload = () => {
      setImagePreview(reader.result as string);
    };
    reader.readAsDataURL(file);
  }

  async function handleIdentify() {
    if (!imagePreview) return;
    setScanning(true);
    setScanError('');

    try {
      const res = await fetch('/api/identify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: imagePreview }),
      });
      const data = await res.json();
      if (!res.ok) {
        setScanError(data.error || 'Erkennung fehlgeschlagen.');
      } else {
        setBrand(data.brand || '');
        setModel(data.model || '');
        setYear(data.year || '');
        setBodyType(data.bodyType || '');
        setRarity(data.rarity || 'Common');
        setFunFact(data.funFact || '');
        setHasScanned(true);
      }
    } catch {
      setScanError('Netzwerkfehler bei der KI-Erkennung.');
    } finally {
      setScanning(false);
    }
  }

  async function handleSaveCard(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !imageFile) return;
    setSaving(true);
    setScanError('');

    try {
      const ext = imageFile.name.split('.').pop() || 'jpg';
      const filePath = `${user.id}/${Date.now()}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from('car-images')
        .upload(filePath, imageFile);

      if (uploadError) {
        setScanError(`Upload-Fehler: ${uploadError.message}`);
        setSaving(false);
        return;
      }

      const { data: publicUrlData } = supabase.storage
        .from('car-images')
        .getPublicUrl(filePath);

      const displayName =
        (user.user_metadata?.spotter_name as string) ||
        user.email?.split('@')[0] ||
        'Spotter';

      const { error: insertError } = await supabase.from('car_cards').insert({
        user_id: user.id,
        spotter_name: displayName,
        brand: brand.trim(),
        model: model.trim(),
        year: year.trim() || null,
        body_type: bodyType.trim() || null,
        rarity,
        fun_fact: funFact.trim() || null,
        image_url: publicUrlData.publicUrl,
      });

      if (insertError) {
        setScanError(`Speicher-Fehler: ${insertError.message}`);
      } else {
        setImageFile(null);
        setImagePreview('');
        setHasScanned(false);
        setBrand('');
        setModel('');
        setYear('');
        setBodyType('');
        setFunFact('');
        await fetchCards();
        setActiveTab('garage');
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteCard(id: string) {
    const { error } = await supabase.from('car_cards').delete().eq('id', id);
    if (!error) {
      setCards((prev) => prev.filter((c) => c.id !== id));
    }
  }

  const myCards = cards.filter((c) => c.user_id === user?.id);
  const displayedCards = (activeTab === 'garage' ? myCards : cards).filter(
    (c) => rarityFilter === 'All' || c.rarity === rarityFilter
  );

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col bg-zinc-950 pb-24">
      {/* Header */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-zinc-800/80 bg-zinc-950/85 px-4 py-3.5 backdrop-blur-lg">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-red-500 text-sm font-black text-zinc-950">
            C
          </span>
          <h1 className="text-lg font-bold tracking-tight text-white">CarDex</h1>
        </div>
        {user ? (
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-full border border-zinc-800 bg-zinc-900 px-3 py-1 text-xs text-zinc-300 hover:bg-zinc-800"
          >
            <LogOut className="h-3.5 w-3.5" />
            Abmelden
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setActiveTab('garage')}
            className="inline-flex items-center gap-1.5 rounded-full bg-amber-500 px-3 py-1 text-xs font-semibold text-zinc-950"
          >
            <User className="h-3.5 w-3.5" />
            Login
          </button>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1 px-4 pt-4">
        {user && showPwaHint && (
          <div className="mb-4 flex items-start justify-between gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs text-amber-200">
            <div>
              <p className="font-bold text-amber-400">Als iPhone-App nutzen</p>
              <p className="mt-0.5 leading-relaxed text-zinc-300">
                Tippe in Safari auf <strong>Teilen</strong> (Quadrat mit Pfeil) und dann auf{' '}
                <strong>Zum Home-Bildschirm</strong>, um CarDex als Vollbild-App zu öffnen.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowPwaHint(false)}
              className="shrink-0 rounded-lg px-2 py-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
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
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5">
                <h2 className="text-lg font-bold text-white">
                  {authMode === 'login' ? 'Anmelden' : 'Account erstellen'}
                </h2>
                <p className="mt-1 text-xs text-zinc-400">
                  Melde dich an, um deine gespotteten Autos in deiner Garage zu speichern.
                </p>

                <form onSubmit={handleAuth} className="mt-4 space-y-3">
                  <input
                    type="text"
                    required
                    placeholder="Spotter-Name (z.B. max_cars)"
                    value={spotterName}
                    onChange={(e) => setSpotterName(e.target.value)}
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 text-sm text-white outline-none focus:border-amber-500"
                  />
                  <input
                    type="password"
                    required
                    placeholder="Passwort (min. 6 Zeichen)"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 text-sm text-white outline-none focus:border-amber-500"
                  />
                  {authError && <p className="text-xs text-red-400">{authError}</p>}
                  <button
                    type="submit"
                    disabled={authLoading}
                    className="w-full rounded-xl bg-amber-500 py-2.5 text-sm font-bold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-50"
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
                    className="rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-300 outline-none"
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
                    <Loader2 className="h-6 w-6 animate-spin text-amber-500" />
                  </div>
                ) : displayedCards.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-zinc-800 p-8 text-center">
                    <p className="text-sm text-zinc-400">
                      Noch keine Autos vorhanden. Spotte jetzt das erste Auto!
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4">
                    {displayedCards.map((card) => (
                      <CarCardView
                        key={card.id}
                        card={card}
                        isOwner={user?.id === card.user_id}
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
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5 text-center">
                <p className="text-sm text-zinc-300">
                  Bitte melde dich zuerst an, um Autos zu spotten und zu speichern.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab('garage')}
                  className="mt-3 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-zinc-950"
                >
                  Zum Login
                </button>
              </div>
            ) : (
              <>
                <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-zinc-700 bg-zinc-900/50 p-6 text-center transition hover:border-amber-500/70">
                  {imagePreview ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={imagePreview}
                      alt="Vorschau"
                      className="max-h-56 rounded-xl object-cover"
                    />
                  ) : (
                    <>
                      <Upload className="mb-2 h-8 w-8 text-amber-500" />
                      <span className="text-sm font-medium text-white">
                        Foto aufnehmen oder auswählen
                      </span>
                      <span className="mt-1 text-xs text-zinc-400">
                        Kamera oder Galerie (iPhone / Android / PC)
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

                {imagePreview && !hasScanned && (
                  <button
                    type="button"
                    onClick={handleIdentify}
                    disabled={scanning}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 py-3 text-sm font-bold text-zinc-950 disabled:opacity-50"
                  >
                    {scanning ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        NVIDIA KI erkennt Auto...
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-4 w-4" />
                        Mit KI erkennen
                      </>
                    )}
                  </button>
                )}

                {scanError && (
                  <p className="rounded-xl bg-red-500/10 p-3 text-xs text-red-400">
                    {scanError}
                  </p>
                )}

                {hasScanned && (
                  <form onSubmit={handleSaveCard} className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4">
                    <p className="text-xs font-semibold uppercase tracking-wider text-amber-400">
                      Ergebnis prüfen & speichern
                    </p>
                    <div className="grid grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        required
                        placeholder="Marke"
                        value={brand}
                        onChange={(e) => setBrand(e.target.value)}
                        className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white outline-none focus:border-amber-500"
                      />
                      <input
                        type="text"
                        required
                        placeholder="Modell"
                        value={model}
                        onChange={(e) => setModel(e.target.value)}
                        className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white outline-none focus:border-amber-500"
                      />
                      <input
                        type="text"
                        placeholder="Baujahr"
                        value={year}
                        onChange={(e) => setYear(e.target.value)}
                        className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white outline-none focus:border-amber-500"
                      />
                      <input
                        type="text"
                        placeholder="Karosserie"
                        value={bodyType}
                        onChange={(e) => setBodyType(e.target.value)}
                        className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white outline-none focus:border-amber-500"
                      />
                    </div>
                    <select
                      value={rarity}
                      onChange={(e) => setRarity(e.target.value as Rarity)}
                      className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white outline-none focus:border-amber-500"
                    >
                      <option value="Common">Common</option>
                      <option value="Rare">Rare</option>
                      <option value="Epic">Epic</option>
                      <option value="Legendary">Legendary</option>
                    </select>
                    <textarea
                      rows={2}
                      placeholder="Fun Fact / Notiz"
                      value={funFact}
                      onChange={(e) => setFunFact(e.target.value)}
                      className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white outline-none focus:border-amber-500"
                    />
                    <button
                      type="submit"
                      disabled={saving}
                      className="w-full rounded-xl bg-amber-500 py-2.5 text-sm font-bold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-50"
                    >
                      {saving ? 'Wird gespeichert...' : 'In Garage speichern'}
                    </button>
                  </form>
                )}
              </>
            )}
          </div>
        )}
      </main>

      {/* Bottom Navigation (iPhone App-Stil) */}
      <nav className="fixed bottom-0 left-1/2 z-40 flex w-full max-w-md -translate-x-1/2 items-center justify-around border-t border-zinc-800 bg-zinc-950/90 px-4 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] backdrop-blur-lg">
        <button
          type="button"
          onClick={() => setActiveTab('explore')}
          className={`flex flex-col items-center gap-1 text-xs ${
            activeTab === 'explore' ? 'text-amber-400 font-semibold' : 'text-zinc-400'
          }`}
        >
          <Compass className="h-5 w-5" />
          Entdecken
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('scan')}
          className="flex -translate-y-3 flex-col items-center justify-center rounded-full bg-gradient-to-br from-amber-500 to-red-500 p-3.5 text-zinc-950 shadow-lg shadow-amber-500/25"
          aria-label="Auto spotten"
        >
          <Camera className="h-6 w-6" />
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('garage')}
          className={`flex flex-col items-center gap-1 text-xs ${
            activeTab === 'garage' ? 'text-amber-400 font-semibold' : 'text-zinc-400'
          }`}
        >
          <Warehouse className="h-5 w-5" />
          Garage
        </button>
      </nav>
    </div>
  );
}
