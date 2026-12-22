// ============================================================================
// ourLight v35 (ourlight.alongwithyou.app) — Cloudflare Pages Sync & Quick Photo Drop Worker
// Works IMMEDIATELY out-of-the-box via Cloudflare Edge Cache + Memory, and
// upgrades automatically to permanent storage if LASERPAINT_KV is bound!
// ============================================================================

const MEM_ROOMS = (globalThis.__LP_MEM_ROOMS = globalThis.__LP_MEM_ROOMS || new Map());

function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Sync-Room",
    "Cache-Control": "no-store"
  };
}

function jsonResp(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders() }
  });
}

function cleanRoomKey(raw) {
  const s = String(raw || "drdirt").trim().toLowerCase().replace(/[^a-z0-9_\-]/g, "");
  return (s || "drdirt").slice(0, 40);
}

function getKvNamespace(env) {
  return env?.LASERPAINT_KV || env?.WITHYOU_KV || env?.KV || env?.CLOUD_SYNC || null;
}

async function readRoomData(room, env) {
  const key = `laserpaint_room_v5:${room}`;
  const kv = getKvNamespace(env);

  // 1. Try permanent KV first if bound
  if (kv && typeof kv.get === "function") {
    try {
      const fromKv = await kv.get(key, "json");
      if (fromKv && typeof fromKv === "object") {
        MEM_ROOMS.set(room, fromKv);
        return { data: fromKv, storageMode: "permanent_kv" };
      }
    } catch (_) {}
  }

  // 2. Try Cloudflare R2 if bound
  if (env?.LASERPAINT_R2 && typeof env.LASERPAINT_R2.get === "function") {
    try {
      const obj = await env.LASERPAINT_R2.get(`${key}.json`);
      if (obj) {
        const parsed = await obj.json();
        MEM_ROOMS.set(room, parsed);
        return { data: parsed, storageMode: "permanent_r2" };
      }
    } catch (_) {}
  }

  // 3. Try Cloudflare Edge Cache API (works with ZERO bindings configured!)
  try {
    const cache = caches?.default;
    if (cache) {
      const cacheReq = new Request(`https://laserpaint-sync.internal/${encodeURIComponent(key)}`);
      const hit = await cache.match(cacheReq);
      if (hit) {
        const parsed = await hit.json();
        MEM_ROOMS.set(room, parsed);
        return { data: parsed, storageMode: kv ? "permanent_kv" : "edge_instant" };
      }
    }
  } catch (_) {}

  // 4. Fallback to warm isolate memory
  const mem = MEM_ROOMS.get(room) || { jobs: [], photos: [], templates: [], updatedAt: 0 };
  return { data: mem, storageMode: kv ? "permanent_kv" : "edge_instant" };
}

async function writeRoomData(room, roomObj, env) {
  const key = `laserpaint_room_v5:${room}`;
  roomObj.updatedAt = Date.now();
  // Keep newest 40 jobs and newest 40 quick-drop photos so payloads stay fast
  if (Array.isArray(roomObj.jobs)) {
    roomObj.jobs.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    roomObj.jobs = roomObj.jobs.slice(0, 40);
  } else {
    roomObj.jobs = [];
  }
  if (Array.isArray(roomObj.photos)) {
    roomObj.photos.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    roomObj.photos = roomObj.photos.slice(0, 40);
  } else {
    roomObj.photos = [];
  }
  if (Array.isArray(roomObj.templates)) {
    roomObj.templates.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    roomObj.templates = roomObj.templates.slice(0, 60);
  } else {
    roomObj.templates = [];
  }

  MEM_ROOMS.set(room, roomObj);
  const serialized = JSON.stringify(roomObj);

  // Save to Edge Cache for fast zero-setup local PoP sharing
  try {
    const cache = caches?.default;
    if (cache) {
      const cacheReq = new Request(`https://laserpaint-sync.internal/${encodeURIComponent(key)}`);
      await cache.put(
        cacheReq,
        new Response(serialized, {
          headers: {
            "Content-Type": "application/json",
            "Cache-Control": "public, max-age=604800"
          }
        })
      );
    }
  } catch (_) {}

  // Save to permanent KV if bound
  const kv = getKvNamespace(env);
  if (kv && typeof kv.put === "function") {
    await kv.put(key, serialized);
    return "permanent_kv";
  }

  // Save to permanent R2 if bound
  if (env?.LASERPAINT_R2 && typeof env.LASERPAINT_R2.put === "function") {
    await env.LASERPAINT_R2.put(`${key}.json`, serialized);
    return "permanent_r2";
  }

  return "edge_instant";
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS" && url.pathname.startsWith("/api/")) {
      return new Response(null, { status: 204, headers: corsHeaders() });
    }

    if (url.pathname.startsWith("/api/sync")) {
      const room = cleanRoomKey(url.searchParams.get("room") || request.headers.get("X-Sync-Room") || "drdirt");

      if (url.pathname === "/api/sync/pull" && request.method === "GET") {
        const { data, storageMode } = await readRoomData(room, env);
        return jsonResp({
          ok: true,
          room,
          storageMode,
          updatedAt: data.updatedAt || 0,
          jobs: data.jobs || [],
          photos: data.photos || [],
          templates: data.templates || []
        });
      }

      if (url.pathname === "/api/sync/push-job" && request.method === "POST") {
        const body = await request.json().catch(() => null);
        if (!body || !body.job || !body.job.id) {
          return jsonResp({ ok: false, error: "Missing job data" }, 400);
        }
        const { data } = await readRoomData(room, env);
        const incoming = body.job;
        incoming.updatedAt = incoming.updatedAt || Date.now();
        data.jobs = (data.jobs || []).filter(j => j.id !== incoming.id);
        data.jobs.unshift(incoming);
        const storageMode = await writeRoomData(room, data, env);
        return jsonResp({ ok: true, room, storageMode, jobCount: data.jobs.length, updatedAt: data.updatedAt });
      }

      if (url.pathname === "/api/sync/push-photo" && request.method === "POST") {
        const body = await request.json().catch(() => null);
        const incomingList = Array.isArray(body?.photos) ? body.photos : (body?.photo ? [body.photo] : []);
        if (!incomingList.length) {
          return jsonResp({ ok: false, error: "Missing photo data" }, 400);
        }
        const { data } = await readRoomData(room, env);
        data.photos = data.photos || [];
        for (const p of incomingList) {
          if (!p || !p.id || !p.src) continue;
          p.updatedAt = p.updatedAt || Date.now();
          data.photos = data.photos.filter(x => x.id !== p.id);
          data.photos.unshift(p);
        }
        const storageMode = await writeRoomData(room, data, env);
        return jsonResp({ ok: true, room, storageMode, photoCount: data.photos.length, updatedAt: data.updatedAt });
      }

      if (url.pathname === "/api/sync/push-template" && request.method === "POST") {
        const body = await request.json().catch(() => null);
        if (!body || !body.template || !body.template.id) {
          return jsonResp({ ok: false, error: "Missing template data" }, 400);
        }
        const { data } = await readRoomData(room, env);
        const incoming = body.template;
        incoming.updatedAt = incoming.updatedAt || Date.now();
        data.templates = (data.templates || []).filter(t => t.id !== incoming.id);
        data.templates.unshift(incoming);
        const storageMode = await writeRoomData(room, data, env);
        return jsonResp({ ok: true, room, storageMode, templateCount: data.templates.length, updatedAt: data.updatedAt });
      }

      if (url.pathname === "/api/sync/delete-item" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const { data } = await readRoomData(room, env);
        if (body.jobId) data.jobs = (data.jobs || []).filter(j => j.id !== body.jobId);
        if (body.photoId) data.photos = (data.photos || []).filter(p => p.id !== body.photoId);
        if (body.templateId) data.templates = (data.templates || []).filter(t => t.id !== body.templateId);
        const storageMode = await writeRoomData(room, data, env);
        return jsonResp({ ok: true, room, storageMode, updatedAt: data.updatedAt });
      }

      return jsonResp({ ok: false, error: "Unknown sync endpoint" }, 404);
    }

    // Serve static frontend (index.html) via Cloudflare Pages ASSETS binding
    if (env && env.ASSETS && typeof env.ASSETS.fetch === "function") {
      const assetResp = await env.ASSETS.fetch(request);
      if (url.pathname === "/" || url.pathname.endsWith(".html") || url.pathname.endsWith("sw.js")) {
        const hdrs = new Headers(assetResp.headers);
        hdrs.set("Cache-Control", "no-cache, no-store, must-revalidate");
        return new Response(assetResp.body, { status: assetResp.status, statusText: assetResp.statusText, headers: hdrs });
      }
      return assetResp;
    }
    return new Response("ourLight Worker Active", { status: 200 });
  }
};
