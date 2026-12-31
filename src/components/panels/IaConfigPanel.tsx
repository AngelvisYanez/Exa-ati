"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { agentsIn, IA_MODELS, LLM_AGENTS, type IaProvider, type LlmAgent, type LlmProvider } from "@/lib/ia-providers";
import { sriClient } from "@/lib/sriClient";

type DirectProvider = "gemini" | "claude";
type DirectChoice = DirectProvider | "disabled";

const labels: Record<LlmProvider, string> = {
  "claude-agent": "Claude Agent",
  "codex-agent": "ChatGPT (Codex)",
  gemini: "Google Gemini",
  claude: "Claude (API)",
};
const directChoices: { id: DirectChoice; label: string }[] = [
  { id: "gemini", label: labels.gemini },
  { id: "claude", label: labels.claude },
  { id: "disabled", label: "Ninguna" },
];
const notConfigured: Record<LlmProvider, boolean> = { "claude-agent": false, "codex-agent": false, gemini: false, claude: false };
const errorMessage = (error: unknown, fallback: string) => (error instanceof Error ? error.message : fallback);

export default function IaConfigPanel() {
  const [provider, setProvider] = useState<IaProvider | null>(null);
  const [configured, setConfigured] = useState(notConfigured);
  const [maskedKeys, setMaskedKeys] = useState<Record<DirectProvider, string | null>>({ gemini: null, claude: null });
  const [direct, setDirect] = useState<DirectChoice>("gemini");
  const [model, setModel] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [pending, setPending] = useState<LlmAgent | "save" | "test" | null>(null);
  const [loadError, setLoadError] = useState(false);

  function applyConfig(result: Awaited<ReturnType<typeof sriClient.getIaConfig>>) {
    setProvider(result.provider);
    setConfigured({ ...notConfigured, ...result.configured });
    setMaskedKeys(result.maskedKeys ?? { gemini: null, claude: null });
  }

  useEffect(() => {
    let active = true;
    sriClient.getIaConfig().then((result) => {
      if (!active) return;
      if (!result.success) {
        setLoadError(true);
        return;
      }
      applyConfig(result);
      const saved: IaProvider = result.provider;
      if (saved === "gemini" || saved === "claude" || saved === "disabled") {
        setDirect(saved);
        setModel(saved === "disabled" ? "" : result.model ?? "");
      } else {
        setDirect(!result.configured?.gemini && result.configured?.claude ? "claude" : "gemini");
      }
    }).catch(() => {
      if (active) setLoadError(true);
    });
    return () => { active = false; };
  }, []);

  if (loadError) return <p role="alert" className="text-sm">No se pudo cargar la configuración de IA. Recarga la página.</p>;
  if (!provider) {
    return (
      <p role="status" className="flex items-center gap-2 text-sm text-brand-gray-600">
        <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> Cargando Inteligencia IA…
      </p>
    );
  }

  const activeAgents = agentsIn(provider);
  const usesAgents = activeAgents.length > 0;
  const busy = pending !== null;
  // Al apagar el último agente responde la conexión directa elegida, si tiene clave.
  const directReady: DirectChoice = direct !== "disabled" && configured[direct] ? direct : "disabled";
  // Las claves de la empresa tienen prioridad sobre las del servidor.
  const canReadFiles = configured.gemini || configured.claude;
  const fileReader = maskedKeys.gemini ? labels.gemini : maskedKeys.claude ? labels.claude : "la clave del servidor";

  async function toggle(agent: LlmAgent) {
    if (busy) return;
    const next = activeAgents.includes(agent) ? activeAgents.filter((item) => item !== agent) : [...activeAgents, agent];
    const nextProvider: IaProvider = next.length === LLM_AGENTS.length ? "agents-auto" : next.at(0) ?? directReady;
    setPending(agent);
    try {
      const nextModel = nextProvider === directReady && model ? model : null;
      applyConfig(await sriClient.updateIaConfig({ provider: nextProvider, model: nextModel }));
      if (next.length) toast.success("Configuración de IA guardada");
      else if (nextProvider === "disabled") toast.warning("El asistente quedó apagado. Activa un agente o guarda una conexión directa.");
      else toast.success(`Ahora responde ${labels[nextProvider as DirectProvider]}`);
    } catch (error) {
      toast.error(errorMessage(error, "No se pudo guardar la configuración."));
    } finally {
      setPending(null);
    }
  }

  async function saveDirect() {
    if (busy) return;
    const key = apiKey.trim();
    if (direct !== "disabled" && !key && !configured[direct]) {
      toast.error(`Escribe la clave de API de ${labels[direct]}.`);
      return;
    }
    setPending("save");
    try {
      applyConfig(await sriClient.updateIaConfig({
        // Con un agente activo solo se guarda la clave: el agente sigue respondiendo.
        ...(!usesAgents && { provider: direct, model: direct === "disabled" ? null : model || null }),
        ...(direct === "gemini" && key && { geminiApiKey: key }),
        ...(direct === "claude" && key && { claudeApiKey: key }),
      }));
      setApiKey("");
      toast.success(usesAgents ? "Clave guardada" : direct === "disabled" ? "Asistente apagado" : "Conexión directa guardada");
    } catch (error) {
      toast.error(errorMessage(error, "No se pudo guardar la configuración."));
    } finally {
      setPending(null);
    }
  }

  async function test(target: LlmProvider) {
    if (busy) return;
    setPending("test");
    try {
      const isDirect = target === direct;
      const result = await sriClient.testIaConnection({
        provider: target,
        model: (isDirect && model) || undefined,
        apiKey: (isDirect && apiKey.trim()) || undefined,
      });
      if (result.success) toast.success(result.message);
      else toast.error(result.message);
    } catch (error) {
      toast.error(errorMessage(error, "No se pudo probar la conexión."));
    } finally {
      setPending(null);
    }
  }

  return (
    <div aria-busy={busy} className="space-y-6">
      <section aria-labelledby="ia-agentes">
        <h3 id="ia-agentes" className="text-sm font-bold text-brand-gray-800">Agentes</h3>
        <div className="divide-y divide-brand-gray-100">
          {LLM_AGENTS.map((agent) => {
            const selected = activeAgents.includes(agent);
            return (
              <div key={agent} className="flex items-center justify-between gap-4 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-brand-gray-800">{labels[agent]}</p>
                  <p className="text-xs text-brand-gray-600">
                    {pending === agent ? (selected ? "Desactivando…" : "Comprobando que responda…")
                      : configured[agent] ? (selected ? "Activo" : "Disponible. Se comprueba al activarlo.")
                      : "Pendiente de configurar en el servidor"}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  {selected && (
                    <Button type="button" variant="outline" size="sm" disabled={busy} aria-label={`Probar ${labels[agent]}`} onClick={() => void test(agent)}>
                      Probar
                    </Button>
                  )}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={selected}
                    aria-label={labels[agent]}
                    disabled={busy || (!selected && !configured[agent])}
                    onClick={() => void toggle(agent)}
                    className={`relative h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${selected ? "bg-exito-solido" : "bg-brand-gray-200"}`}
                  >
                    <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${selected ? "left-[22px]" : "left-0.5"}`} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
        {usesAgents && (
          <p className="text-xs text-brand-gray-600">
            {activeAgents.length > 1 && "Claude responde primero y ChatGPT lo releva si no está disponible. "}
            {canReadFiles ? `Los PDF y las fotos se leen con ${fileReader}.` : "Para leer PDF y fotos, guarda abajo una clave de Gemini o Claude."}
          </p>
        )}
      </section>

      <section aria-labelledby="ia-directa" className="space-y-3 border-t border-brand-gray-100 pt-5">
        <div>
          <h3 id="ia-directa" className="text-sm font-bold text-brand-gray-800">Conexión directa</h3>
          <p className="text-xs text-brand-gray-600">
            {usesAgents ? "Lee los PDF y las fotos, y responde si apagas los agentes."
              : provider === "disabled" ? "El asistente está apagado."
              : !configured[provider as DirectProvider] ? `Falta la clave de ${labels[provider as DirectProvider]}.` : `Ahora responde ${labels[provider as DirectProvider]}.`}
          </p>
        </div>

        <fieldset disabled={busy} className="flex flex-wrap gap-x-5 gap-y-2">
          <legend className="sr-only">Proveedor de la conexión directa</legend>
          {directChoices.map(({ id, label }) => (
            <label key={id} className="flex min-h-8 cursor-pointer items-center gap-2 text-sm text-brand-gray-800">
              <input
                type="radio"
                name="ia-directa"
                className="accent-brand-red"
                checked={direct === id}
                onChange={() => { setDirect(id); setModel(""); setApiKey(""); }}
              />
              {label}
            </label>
          ))}
        </fieldset>

        {direct !== "disabled" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1.5 text-xs font-semibold text-brand-gray-700">
              <span className="block">Clave de API</span>
              <Input
                type="password"
                autoComplete="off"
                value={apiKey}
                disabled={busy}
                placeholder={configured[direct] ? "Escribe otra para reemplazarla" : ""}
                onChange={(event) => setApiKey(event.target.value)}
              />
              <span className="block font-normal text-brand-gray-600">
                {maskedKeys[direct] ? `Guardada: ••••${maskedKeys[direct].slice(-4)}` : configured[direct] ? "Usa la clave del servidor" : "Sin clave guardada"}
              </span>
            </label>
            {!usesAgents && (
              <label className="space-y-1.5 text-xs font-semibold text-brand-gray-700">
                <span className="block">Modelo</span>
                <select
                  value={model}
                  disabled={busy}
                  onChange={(event) => setModel(event.target.value)}
                  className="h-8 w-full rounded-lg border border-input bg-card px-2.5 text-sm font-normal text-brand-gray-800"
                >
                  <option value="">Predeterminado del servidor</option>
                  {model && !IA_MODELS[direct].includes(model) && <option value={model}>{model} (guardado)</option>}
                  {IA_MODELS[direct].map((item) => <option key={item} value={item}>{item}</option>)}
                </select>
              </label>
            )}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {direct === "disabled" ? (
            !usesAgents && provider !== "disabled" && (
              <Button type="button" variant="destructive" disabled={busy} onClick={() => void saveDirect()}>Apagar asistente</Button>
            )
          ) : (
            <>
              <Button type="button" disabled={busy || (usesAgents && !apiKey.trim())} onClick={() => void saveDirect()}>
                {pending === "save" ? "Guardando…" : usesAgents ? "Guardar clave" : "Guardar conexión"}
              </Button>
              <Button type="button" variant="outline" disabled={busy || (!apiKey.trim() && !configured[direct])} onClick={() => void test(direct)}>
                {pending === "test" ? "Probando…" : "Probar conexión"}
              </Button>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
