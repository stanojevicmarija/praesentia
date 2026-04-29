// api/replace-item.js
// Praesentia backend proxy — generates a single replacement item via Google Gemini

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'API key not configured on server' });
  }

  try {
    const { answers, section, oldItem, feedback } = req.body;
    if (!answers || !section || !oldItem || !feedback) {
      return res.status(400).json({ error: 'Missing required fields in request body' });
    }

    const sectionLabels = {
      venues: 'venue',
      catering: 'catering option',
      decoration: 'decoration vendor',
      invitations: 'invitation design',
    };

    const prompt = `A user is organizing a ${answers.type} in ${answers.city} for ${answers.guests} guests, budget ${answers.budget}, atmosphere "${answers.mood}".

You previously suggested this ${sectionLabels[section]}: "${oldItem.name} — ${oldItem.description}"

The user doesn't like it because: "${feedback}"

Give ONE new, different suggestion that addresses this concern. Return ONLY a JSON object (no markdown fences, no text before or after) with these fields: name, price (string with €), meta (short tag), description (2-3 sentences), review (a short authentic-sounding quote in one sentence).

All text in English.`;

    const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent?key=${apiKey}`;

    const geminiResponse = await fetch(geminiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          parts: [{ text: prompt }]
        }],
        generationConfig: {
          temperature: 1.0,
          maxOutputTokens: 800,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!geminiResponse.ok) {
      const errText = await geminiResponse.text();
      return res.status(502).json({
        error: 'AI service error',
        details: errText.slice(0, 300),
      });
    }

    const data = await geminiResponse.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;

    if (!text) {
      return res.status(502).json({ error: 'Empty response from AI' });
    }

    let item;
    try {
      item = JSON.parse(text);
    } catch (e) {
      const firstBrace = text.indexOf('{');
      const lastBrace = text.lastIndexOf('}');
      if (firstBrace !== -1 && lastBrace > firstBrace) {
        item = JSON.parse(text.slice(firstBrace, lastBrace + 1));
      } else {
        return res.status(502).json({ error: 'AI returned invalid JSON' });
      }
    }

    return res.status(200).json({ item });
  } catch (err) {
    console.error('Server error:', err);
    return res.status(500).json({
      error: 'Server error',
      message: err.message,
    });
  }
}
