import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.0";
import { corsHeaders } from "../_shared/cors.ts";

// NOTE: this client is bound to the caller's JWT (anon key + Authorization
// header), NOT the service-role key, so RLS enforces clinic isolation on every
// read and write (migration 00016). Previously any valid JWT - including a
// self-registered patient - could list and mutate patients across all clinics.

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: corsHeaders,
      });
    }

    const supabaseClient = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_ANON_KEY") ?? "",
      { global: { headers: { Authorization: authHeader } } }
    );

    const token = authHeader.replace("Bearer ", "");
    const { data: { user }, error: userError } = await supabaseClient.auth.getUser(token);
    if (userError || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: corsHeaders,
      });
    }

    const { action, data } = await req.json();

    switch (action) {
      case "list": {
        const { data: patients, error } = await supabaseClient
          .from("patients")
          .select("*")
          .order("created_at", { ascending: false });
        if (error) throw error;
        return new Response(JSON.stringify({ patients }), { headers: corsHeaders });
      }

      case "get": {
        const { data: patient, error } = await supabaseClient
          .from("patients")
          .select("*")
          .eq("id", data.id)
          .single();
        if (error) throw error;
        return new Response(JSON.stringify({ patient }), { headers: corsHeaders });
      }

      case "create": {
        // clinic_id is never taken from the body: the database trigger sets it
        // from the caller's verified clinic membership.
        const { clinic_id: _ignored, ...safe } = data ?? {};
        const { data: patient, error } = await supabaseClient
          .from("patients")
          .insert({ ...safe })
          .select()
          .single();
        if (error) throw error;
        return new Response(JSON.stringify({ patient }), { headers: corsHeaders });
      }

      case "update": {
        const { id, ...updateData } = data;
        delete (updateData as Record<string, unknown>).clinic_id;
        const { data: patient, error } = await supabaseClient
          .from("patients")
          .update(updateData)
          .eq("id", id)
          .select()
          .single();
        if (error) throw error;
        return new Response(JSON.stringify({ patient }), { headers: corsHeaders });
      }

      default:
        return new Response(JSON.stringify({ error: "Invalid action" }), {
          status: 400,
          headers: corsHeaders,
        });
    }
  } catch (err) {
    console.error("Error:", err);
    return new Response(JSON.stringify({ error: "Internal error" }), {
      status: 500,
      headers: corsHeaders,
    });
  }
});
