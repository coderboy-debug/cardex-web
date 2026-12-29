import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  try {
    const { imageBase64 } = await req.json();

    if (!imageBase64 || typeof imageBase64 !== 'string') {
      return NextResponse.json({ error: 'Kein Bild übermittelt.' }, { status: 400 });
    }

    const apiKey = process.env.NVIDIA_API_KEY?.trim();

    if (!apiKey) {
      return NextResponse.json({
        demo: true,
        bbox: [100, 100, 900, 900],
      });
    }

    const prompt = `Finde das Haupt-Auto in diesem Bild und gib AUSSCHLIESSLICH ein valides JSON-Objekt (ohne Markdown) zurück mit der Bounding-Box des Autos im Bereich 0 bis 1000:
{
  "bbox": [ymin, xmin, ymax, xmax]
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
        max_tokens: 120,
        temperature: 0.1,
      }),
    });

    if (!response.ok) {
      // Fallback: kein harter Abbruch, sondern Originalbild verwenden
      return NextResponse.json({ bbox: null, fallback: true });
    }

    const data = await response.json();
    const rawContent: string = data?.choices?.[0]?.message?.content ?? '';
    const jsonMatch = rawContent.match(/\{[\s\S]*\}/);

    if (!jsonMatch) {
      return NextResponse.json({ bbox: null, fallback: true });
    }

    const parsed = JSON.parse(jsonMatch[0]);
    const bbox = Array.isArray(parsed.bbox) && parsed.bbox.length === 4 ? parsed.bbox : null;

    return NextResponse.json({ bbox, fallback: false });
  } catch {
    return NextResponse.json({ bbox: null, fallback: true });
  }
}
