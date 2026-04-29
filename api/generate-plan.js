// api/generate-plan.js
// Praesentia backend proxy — generates an event plan via Google Gemini
// API key is stored as Vercel environment variable: GEMINI_API_KEY

export default async function handler(req, res) {
  // Only POST allowed
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'API key not configured on server' });
  }

  try {
    const { answers } = req.body;
    if (!answers) {
      return res.status(400).json({ error: 'Missing answers in request body' });
    }

    const prompt = buildPlanPrompt(answers);

    const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent?key=${apiKey}`;

    const geminiResponse = await fetch(geminiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          parts: [{ text: prompt }]
        }],
        generationConfig: {
          temperature: 0.9,
          maxOutputTokens: 3000,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!geminiResponse.ok) {
      const errText = await geminiResponse.text();
      console.error('Gemini API error:', errText);
      return res.status(502).json({
        error: 'AI service error',
        details: errText.slice(0, 300),
      });
    }

    const data = await geminiResponse.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;

    if (!text) {
      return res.status(502).json({
        error: 'Empty response from AI',
        raw: JSON.stringify(data).slice(0, 300),
      });
    }

    // Try to parse JSON
    let plan;
    try {
      plan = JSON.parse(text);
    } catch (e) {
      // Fallback: extract JSON from text
      const firstBrace = text.indexOf('{');
      const lastBrace = text.lastIndexOf('}');
      if (firstBrace !== -1 && lastBrace > firstBrace) {
        plan = JSON.parse(text.slice(firstBrace, lastBrace + 1));
      } else {
        return res.status(502).json({
          error: 'AI returned invalid JSON',
          raw: text.slice(0, 300),
        });
      }
    }

    // Validate shape
    if (!plan.venues || !plan.catering || !plan.decoration || !plan.invitations) {
      return res.status(502).json({
        error: 'Plan missing required sections',
        keys: Object.keys(plan),
      });
    }

    return res.status(200).json({ plan });
  } catch (err) {
    console.error('Server error:', err);
    return res.status(500).json({
      error: 'Server error',
      message: err.message,
    });
  }
}

function buildPlanPrompt(a) {
  return `You are an expert business event planner working in the Balkans / Southeast Europe region (Serbia, Croatia, Slovenia, Bosnia, North Macedonia). A client gave you these details:

- Event type: ${a.type}
- Number of guests: ${a.guests}
- Budget: ${a.budget}
- City: ${a.city}
- Timing: ${a.when}
- Atmosphere: ${a.mood}
- Special requirements: ${Array.isArray(a.special) ? a.special.join(', ') : a.special}

Propose a concrete plan. Be REALISTIC for the city and budget — don't fabricate specific named venues you can't verify exist, but you may use realistic venue types and plausible names typical of the local market. Prices should be realistic for regional conditions in EUR.

Return ONLY a valid JSON object — no markdown code fences, no text before, no text after. Just the JSON. Use this exact shape:

{
  "venues": [
    { "name": "...", "price": "from €X", "meta": "capacity · venue type", "description": "2-3 sentences explaining why it fits this event", "review": "short authentic-sounding quote like one would find on Google Maps" }
  ],
  "catering": [
    { "name": "...", "price": "€X per person", "meta": "menu style", "description": "...", "review": "..." }
  ],
  "decoration": [
    { "name": "...", "price": "from €X", "meta": "decoration style", "description": "...", "review": "..." }
  ],
  "invitations": [
    { "name": "...", "price": "from €X", "meta": "format · style", "description": "...", "review": "..." }
  ]
}

Provide 3 venues, 2 catering options, 2 decoration vendors, 2 invitation designs. All must be relevant for ${a.city} and tuned to a "${a.mood}" atmosphere. All text MUST be in English. Reviews should sound like real customer quotes.`;
}
