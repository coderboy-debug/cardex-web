import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  try {
    const { imageBase64 } = await req.json();

    if (!imageBase64 || typeof imageBase64 !== 'string') {
      return NextResponse.json({ error: 'Kein Bild übermittelt.' }, { status: 400 });
    }

    const apiKey = process.env.NVIDIA_API_KEY?.trim();

    // Demo-/Fallback-Modus, falls noch kein NVIDIA_API_KEY in .env.local eingetragen wurde
    if (!apiKey) {
      return NextResponse.json({
        demo: true,
        brand: 'Porsche',
        model: '911 GT3 (Demo)',
        year: '2022',
        bodyType: 'Coupé',
        rarity: 'Epic',
        funFact: 'Demo-Modus aktiv: Trage deinen kostenlosen NVIDIA_API_KEY in .env.local ein, um echte KI-Erkennung zu nutzen.',
      });
    }

    const prompt = `Analysiere dieses Auto-Foto und antworte AUSSCHLIESSLICH mit einem validen JSON-Objekt (ohne Markdown-Codeblock) mit exakt diesen Feldern:
{
  "brand": "Marke, z.B. Porsche",
  "model": "Modell, z.B. 911 GT3",
  "year": "Geschätztes Baujahr oder Generation, z.B. 2022",
  "bodyType": "Karosserieform auf Deutsch, z.B. Coupé, SUV, Limousine, Kombi, Cabrio, Sportwagen",
  "rarity": "Einer der Werte: Common, Rare, Epic, Legendary",
  "funFact": "Ein kurzer, spannender Fakt zum Auto auf Deutsch (max. 120 Zeichen)"
}`;

    const response = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: 'nvidia/nemotron-3.5-super-vl-120b-a12b',
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: prompt },
              {
                type: 'image_url',
                image_url: { url: imageBase64 },
              },
            ],
          },
        ],
        max_tokens: 300,
        temperature: 0.2,
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      return NextResponse.json(
        { error: `NVIDIA API Fehler (${response.status}): ${errText}` },
        { status: 502 }
      );
    }

    const data = await response.json();
    const rawContent: string = data?.choices?.[0]?.message?.content ?? '';

    const jsonMatch = rawContent.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return NextResponse.json(
        { error: 'KI-Antwort konnte nicht als JSON gelesen werden.' },
        { status: 500 }
      );
    }

    const parsed = JSON.parse(jsonMatch[0]);
    const validRarities = ['Common', 'Rare', 'Epic', 'Legendary'];
    const rarity = validRarities.includes(parsed.rarity) ? parsed.rarity : 'Common';

    return NextResponse.json({
      demo: false,
      brand: parsed.brand || 'Unbekannt',
      model: parsed.model || 'Modell',
      year: parsed.year || 'Unbekannt',
      bodyType: parsed.bodyType || 'PKW',
      rarity,
      funFact: parsed.funFact || '',
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unbekannter Fehler' },
      { status: 500 }
    );
  }
}
