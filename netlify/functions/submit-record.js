exports.handler = async function (event) {
  if (event.httpMethod !== "POST") {
    return json(405, { error: "Método no permitido." });
  }

  try {
    const body = JSON.parse(event.body || "{}");
    const track = Number.parseInt(body.track, 10);
    const lineMode = String(body.line_mode || "hybrid");
    const name = cleanText(body.name, 40, "Invitado");
    const course = cleanText(body.course, 20, "-");
    const timeMs = Number.parseInt(body.time_ms, 10);
    const penalties = Number.parseInt(body.penalties || 0, 10);
    const params = body.params && typeof body.params === "object" ? body.params : {};

    if (!Number.isInteger(track) || track < 1 || track > 13) {
      return json(400, { error: "Pista inválida." });
    }
    if (!["black", "white", "hybrid"].includes(lineMode)) {
      return json(400, { error: "Tipo de línea inválido." });
    }
    if (!Number.isInteger(timeMs) || timeMs < 1500 || timeMs > 30 * 60 * 1000) {
      return json(400, { error: "Tiempo fuera del rango permitido." });
    }
    if (!Number.isInteger(penalties) || penalties < 0 || penalties > 999) {
      return json(400, { error: "Penalizaciones inválidas." });
    }

    const supabaseUrl = process.env.SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceKey) {
      return json(503, { error: "La base de datos todavía no está configurada." });
    }

    const authHeaders = {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`
    };

    const previousBestQuery = new URL(`${supabaseUrl}/rest/v1/line_records`);
    previousBestQuery.searchParams.set("select", "time_ms,penalties");
    previousBestQuery.searchParams.set("track", `eq.${track}`);
    previousBestQuery.searchParams.set("line_mode", `eq.${lineMode}`);
    previousBestQuery.searchParams.set("order", "time_ms.asc,penalties.asc,created_at.asc");
    previousBestQuery.searchParams.set("limit", "1");

    const previousBestResponse = await fetch(previousBestQuery, { headers: authHeaders });
    const previousBestRows = previousBestResponse.ok ? await previousBestResponse.json() : [];
    const previousBest = Array.isArray(previousBestRows) && previousBestRows.length ? previousBestRows[0] : null;

    const insertResponse = await fetch(`${supabaseUrl}/rest/v1/line_records`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...authHeaders,
        Prefer: "return=representation"
      },
      body: JSON.stringify({
        track,
        line_mode: lineMode,
        name,
        course,
        time_ms: timeMs,
        penalties,
        params
      })
    });

    if (!insertResponse.ok) {
      return json(502, { error: "No se pudo guardar el récord." });
    }

    const insertedRows = await insertResponse.json();
    const inserted = Array.isArray(insertedRows) ? insertedRows[0] : null;

    const rankingQuery = new URL(`${supabaseUrl}/rest/v1/line_records`);
    rankingQuery.searchParams.set("select", "id,name,course,time_ms,penalties,created_at");
    rankingQuery.searchParams.set("track", `eq.${track}`);
    rankingQuery.searchParams.set("line_mode", `eq.${lineMode}`);
    rankingQuery.searchParams.set("order", "time_ms.asc,penalties.asc,created_at.asc");
    rankingQuery.searchParams.set("limit", "5000");

    const rankingResponse = await fetch(rankingQuery, { headers: authHeaders });
    const allRecords = rankingResponse.ok ? await rankingResponse.json() : [];
    const safeRecords = Array.isArray(allRecords) ? allRecords : [];
    const positionIndex = inserted ? safeRecords.findIndex(item => Number(item.id) === Number(inserted.id)) : -1;
    const position = positionIndex >= 0 ? positionIndex + 1 : 1;
    const previousBestMs = previousBest ? Number(previousBest.time_ms) : null;

    return json(200, {
      ok: true,
      records: safeRecords.slice(0, 5),
      position,
      total: safeRecords.length || position,
      isRecord: previousBestMs === null || timeMs < previousBestMs,
      tiedRecord: previousBestMs !== null && timeMs === previousBestMs,
      previousBestMs,
      source: "online"
    });
  } catch (error) {
    return json(500, { error: "Error interno al guardar el récord." });
  }
};

function cleanText(value, maxLength, fallback) {
  const text = String(value ?? "").replace(/[<>\u0000-\u001F]/g, "").trim();
  return (text || fallback).slice(0, maxLength);
}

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
