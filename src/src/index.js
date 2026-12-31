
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

      const answer = await env.AI.run(
        "@cf/google/gemma-4-26b-a4b-it",
        {
          messages: [
            {
              role: "system",
              content: "You are JI AI. Reply in the same language as the user: Malagasy, French, or English."
            },
            {
              role: "user",
              content: data.message
            }
          ]
        }
      );

      return Response.json(answer, { headers: cors });
    } catch (error) {
      return Response.json(
        { error: "AI error. Please try again." },
        { status: 500, headers: cors }
      );
    }
  }
};
