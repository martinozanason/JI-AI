
export default {
  async fetch(request, env) {
    const cors = {
      "Access-Control-Allow-Origin": "https://martinozanason.github.io",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type"
    };

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: cors });
    }

    if (request.method !== "POST") {
      return Response.json(
        { error: "Use POST method" },
        { status: 405, headers: cors }
      );
    }

    try {
      const data = await request.json();

      if (data.action === "login") {
        if (!env.JI_LOGIN_CODE) {
          return Response.json(
            { error: "Login not configured" },
            { status: 500, headers: cors }
          );
        }

        if (data.code !== env.JI_LOGIN_CODE) {
          return Response.json(
            { error: "Code incorrect" },
            { status: 401, headers: cors }
          );
        }

        return Response.json({ ok: true }, { headers: cors });
      }
      if (!data.message || typeof data.message !== "string") {
  return Response.json(
    { error: "Message missing" },
    { status: 400, headers: cors }
  );
}

      const history = Array.isArray(data.history)
  ? data.history
      .filter(item =>
        item &&
        (item.role === "user" || item.role === "assistant") &&
        typeof item.content === "string"
      )
      .slice(-12)
  : [];

const previousQuestions = history
  .filter(item => item.role === "user")
  .slice(-2)
  .map(item => item.content);

const stopWords = new Set([
  "inona","ny","vaovao","farany","momba",
  "amin","amin'ny","mba","azafady","omeo",
  "loharano","azo","hamarinina","ahoana",
  "ary","dia","ve","no","ho","fa",
  "what","the","is","about","latest","please",
  "and","for","how","with","from","are",
  "les","des","une","pour","dans","est","que"
]);

const messageText = data.message.trim();

const followUp =
  /^(ary ahoana|ahoana ny tohiny|tohizo|tohiny|miverena amin|ilay teo|io koa)/i.test(messageText);

const queryText =
  followUp && previousQuestions.length
    ? previousQuestions[previousQuestions.length - 1] + " " + messageText
    : messageText;

const searchQuery = queryText
  .toLowerCase()
  .replace(/[^\p{L}\p{N}\s]/gu, " ")
  .split(/\s+/)
  .filter(word => word.length > 2 && !stopWords.has(word))
  .slice(-12)
  .join(" ") || messageText;

let sources = [];

try {
  const searchURL = new URL("https://puri.li/api/search");
  searchURL.searchParams.set("q", searchQuery.slice(0, 600));
  searchURL.searchParams.set("page", "1");

  const searchResponse = await fetch(searchURL.toString());

  if (searchResponse.ok) {
    const searchData = await searchResponse.json();

    const preferredDomains = [
  "marvel.com",
  "thewaltdisneycompany.com",
  "variety.com",
  "deadline.com",
  "hollywoodreporter.com",
  "ew.com",
  "ign.com",
  "gamesradar.com",
  "collider.com",
  "comingsoon.it"
];

const results = Array.isArray(searchData.results)
  ? searchData.results
      .filter(r => {
        if (!r || typeof r.url !== "string") return false;
        if (!/^https:\/\//i.test(r.url)) return false;

        const text = (
          (r.title || "") + " " +
          (r.description || "") + " " +
          r.url
        ).toLowerCase();

        if (
          r.url.includes("tv.apple.com") ||
          /\/show\//i.test(r.url) ||
          /episode \d|season \d|tv series/i.test(text)
        ) return false;

        return /avengers/i.test(text) &&
               /secret[\s-]*wars/i.test(text);
      })
      .map(result => {
        const host = new URL(result.url).hostname
          .replace(/^www\./, "");

        const priority = preferredDomains.some(domain =>
          host === domain || host.endsWith("." + domain)
        ) ? 1 : 0;

        return { result, priority };
      })
      .sort((a, b) => b.priority - a.priority)
      .slice(0, 3)
      .map(item => item.result)
  : [];

    sources = await Promise.all(results.map(async result => {
      try {
        const contextURL = new URL("https://puri.li/api/context");
        contextURL.searchParams.set("url", result.url);

        const contextResponse = await fetch(contextURL.toString());

        if (contextResponse.ok) {
          const context = await contextResponse.json();

          return {
            title: context.title || result.title || "Source",
            url: result.url,
            text: (
              context.content ||
              context.summary ||
              result.description ||
              ""
            ).slice(0, 4000)
          };
        }
      } catch (error) {}

      return {
        title: result.title || "Source",
        url: result.url,
        text: (result.description || "").slice(0, 1000)
      };
    }));
  }
} catch (error) {
  sources = [];
}

const evidence = sources.length
  ? sources.map((s, i) =>
      `[${i + 1}] ${s.title}\nURL: ${s.url}\n${s.text}`
    ).join("\n\n")
  : "No web sources found. Do not invent sources.";

const answer = await env.AI.run(
  "@cf/google/gemma-4-26b-a4b-it",
  {
    messages: [
      {
        role: "system",
        content: "You are JI AI. Reply in Malagasy, French or English according to the user. Maintain conversation context. Use supplied web sources for factual research. Cite claims using [1], [2] or [3]. Never invent URLs, sources or facts. Distinguish confirmed facts from speculation. Purili uses a stored web index, not live fetching. If no relevant sources are found, say that the information could not be verified."
      },
      ...history,
      {
        role: "user",
        content: `${data.message}\n\nWEB SOURCES:\n${evidence}`
      }
    ]
  }
);

const answerText =
  answer?.response ||
  answer?.result?.response ||
  answer?.choices?.[0]?.message?.content ||
  "Tsy nahazo valiny.";

const sourceList = sources.length
  ? "\n\nLOHARANO:\n" + sources.map((s, i) =>
      `[${i + 1}] ${s.title}\n${s.url}`
    ).join("\n\n")
  : "\n\nTsy nahitana loharano azo hamarinina.";

return Response.json(
  {
    response: answerText + sourceList,
    sources: sources.map(s => ({
      title: s.title,
      url: s.url
    }))
  },
  { headers: cors }
);    } catch (error) {
      return Response.json(
        { error: "AI error. Please try again." },
        { status: 500, headers: cors }
      );
    }
  }
};
       
