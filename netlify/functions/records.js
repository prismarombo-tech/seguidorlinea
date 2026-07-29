exports.handler = async function (event) {
  try {
    const track = Number.parseInt(event.queryStringParameters?.track || "1", 10);
    const lineMode = String(event.queryStringParameters?.line_mode || "hybrid");

    if (!Number.isInteger(track) || track < 1 || track > 13) {
      return json(400, { error: "Pista inválida." });
    }

    if (!["black", "white", "hybrid"].includes(lineMode)) {
      return json(400, { error: "Tipo de línea inválido." });
    }

    const supabaseUrl = process.env.SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !serviceKey) {
      return json(503, { error: "La base de datos todavía no está configurada." });
    }

    const query = new URL(`${supabaseUrl}/rest/v1/line_records`);
    query.searchParams.set("select", "name,course,time_ms,penalties,created_at");
    query.searchParams.set("track", `eq.${track}`);
    query.searchParams.set("line_mode", `eq.${lineMode}`);
    query.searchParams.set("order", "time_ms.asc,penalties.asc,created_at.asc");
    query.searchParams.set("limit", "5");

    const response = await fetch(query, {
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`
      }
    });

    if (!response.ok) {
      return json(502, { error: "No se pudieron consultar los récords." });
    }

    const records = await response.json();
    return json(200, { records: Array.isArray(records) ? records : [] });
  } catch (error) {
    return json(500, { error: "Error interno al consultar los récords." });
  }
};

function json(statusCode, body) {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    },
    body: JSON.stringify(body)
  };
}
