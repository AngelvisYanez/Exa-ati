"use client";

import { useEffect, useRef, useState } from "react";
import { sriClient } from "@/lib/sriClient";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { sanitizeHtml } from "@/lib/sanitizeHtml";
import { toast } from "sonner";
import { Send } from "lucide-react";

interface WaMessage {
  id: string;
  sender: "in" | "out";
  text?: string;
  time: string;
  html?: string;
}

const initialWaMessages: WaMessage[] = [];

const estadoConfig: Record<string, { label: string; color: string; bg: string }> = {
  DESCONECTADO: { label: "Desconectado", color: "text-brand-gray-600", bg: "bg-brand-gray-100" },
  VINCULANDO: { label: "Falta escanear", color: "text-amber-700", bg: "bg-amber-50" },
  CONECTADO: { label: "Conectado", color: "text-success", bg: "bg-success-pale" },
};

function getWaTime() {
  const d = new Date();
  return `${d.getHours().toString().padStart(2, "0")}:${d.getMinutes().toString().padStart(2, "0")}`;
}

type WhatsAppMobilePanelProps = {
  /** El plan contratado incluye avisos por WhatsApp. */
  permitido: boolean;
  /** Avisa a la página para refrescar el resumen y los canales. */
  onChange?: () => void;
};

export default function WhatsAppMobilePanel({ permitido, onChange }: WhatsAppMobilePanelProps) {
  const [showDisconnectConfirm, setShowDisconnectConfirm] = useState(false);
  const [waMessages, setWaMessages] = useState<WaMessage[]>(initialWaMessages);
  const [waInput, setWaInput] = useState("");
  const [waTyping, setWaTyping] = useState(false);
  const [showQuickReplies, setShowQuickReplies] = useState(true);
  const waBodyRef = useRef<HTMLDivElement>(null);

  const [mobileQr, setMobileQr] = useState<string | null>(null);
  const [mobileUrl, setMobileUrl] = useState<string | null>(null);
  const [loadingMobile, setLoadingMobile] = useState(true);

  const [waNumero, setWaNumero] = useState("");
  const [destino, setDestino] = useState("");
  const [destinoGuardado, setDestinoGuardado] = useState("");
  const [destinoError, setDestinoError] = useState<string | null>(null);
  const [guardandoDestino, setGuardandoDestino] = useState(false);
  const [waEstado, setWaEstado] = useState("DESCONECTADO");
  const [waQr, setWaQr] = useState<string | null>(null);
  const [servicioDisponible, setServicioDisponible] = useState(true);
  const [canalActivo, setCanalActivo] = useState(true);
  const [notifDocumentos, setNotifDocumentos] = useState(true);
  const [notifGeneracion, setNotifGeneracion] = useState(true);
  const [loadingWa, setLoadingWa] = useState(true);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  useEffect(() => {
    const loadMobileQr = async () => {
      try {
        const res = await sriClient.getMobileQr();
        if (res.success) {
          setMobileQr(res.qr);
          setMobileUrl(res.url);
        }
      } catch (err) {
        console.error("Error al obtener QR móvil:", err);
      } finally {
        setLoadingMobile(false);
      }
    };

    const loadWaStatus = async () => {
      try {
        const res = await sriClient.getWhatsappStatus();
        if (res.success) {
          setWaEstado(res.whatsappEstado);
          setWaNumero(res.whatsappNumero || "");
          setDestino(res.whatsappDestino || "");
          setDestinoGuardado(res.whatsappDestino || "");
          setNotifDocumentos(res.notifDocumentos);
          setNotifGeneracion(res.notifGeneracion);
          setCanalActivo(res.canalActivo);
          setWaQr(res.qr);
          setServicioDisponible(res.servicioDisponible);
        }
      } catch (err) {
        console.error("Error al obtener estado de WhatsApp:", err);
      } finally {
        setLoadingWa(false);
      }
    };

    if (sriClient.isAuthenticated()) {
      loadMobileQr();
      loadWaStatus();
    } else {
      setLoadingMobile(false);
      setLoadingWa(false);
    }
  }, []);

  // Mientras falta escanear, consulta la sesión: el QR cambia cada pocos segundos.
  useEffect(() => {
    if (waEstado !== "VINCULANDO") return;
    let activo = true;
    let timer: ReturnType<typeof setTimeout>;
    const consultar = async () => {
      try {
        const res = await sriClient.getWhatsappStatus();
        if (!activo) return;
        setServicioDisponible(res.servicioDisponible);
        setWaQr(res.qr);
        if (res.whatsappEstado !== "VINCULANDO") {
          const conectado = res.whatsappEstado === "CONECTADO";
          setWaEstado(res.whatsappEstado);
          setWaNumero(res.whatsappNumero || "");
          setDestino(res.whatsappDestino || "");
          setDestinoGuardado(res.whatsappDestino || "");
          setCanalActivo(res.canalActivo);
          setActionMsg(conectado ? "WhatsApp vinculado correctamente." : "El código QR venció sin escanearse. Genera otro para continuar.");
          onChange?.();
          return;
        }
      } catch (err) {
        console.error("Error al consultar la vinculación:", err);
      }
      if (activo) timer = setTimeout(consultar, 3000);
    };
    timer = setTimeout(consultar, 1500);
    return () => {
      activo = false;
      clearTimeout(timer);
    };
    // onChange cambia en cada render de la página y no debe reiniciar la consulta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waEstado]);

  useEffect(() => {
    if (waBodyRef.current) {
      waBodyRef.current.scrollTop = waBodyRef.current.scrollHeight;
    }
  }, [waMessages, waTyping]);

  const handleConnectWa = async () => {
    try {
      setLoadingWa(true);
      setActionMsg(null);
      setWaQr(null);
      const res = await sriClient.connectWhatsapp();
      setServicioDisponible(true);
      setWaEstado(res.estado);
      setWaNumero(res.numero || "");
      if (res.estado === "CONECTADO") {
        setCanalActivo(true);
        setActionMsg("WhatsApp vinculado correctamente.");
      }
      onChange?.();
    } catch (err: unknown) {
      setActionMsg(err instanceof Error ? err.message : "No se pudo generar el código QR.");
    } finally {
      setLoadingWa(false);
    }
  };

  const handleDisconnectWa = async () => {
    setShowDisconnectConfirm(true);
  };

  const confirmDisconnectWa = async () => {
    try {
      setLoadingWa(true);
      setActionMsg(null);
      const res = await sriClient.disconnectWhatsapp();
      if (res.success) {
        setWaEstado("DESCONECTADO");
        setWaNumero("");
        setDestino("");
        setDestinoGuardado("");
        setDestinoError(null);
        setWaQr(null);
        setActionMsg("WhatsApp desvinculado.");
        onChange?.();
        toast.success("WhatsApp desvinculado correctamente");
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error al desconectar.";
      setActionMsg(msg);
      toast.error(msg);
    } finally {
      setLoadingWa(false);
      setShowDisconnectConfirm(false);
    }
  };

  const handleUpdatePreferences = async (docVal: boolean, genVal: boolean) => {
    const prevDoc = notifDocumentos;
    const prevGen = notifGeneracion;
    setNotifDocumentos(docVal);
    setNotifGeneracion(genVal);
    try {
      await sriClient.updateWhatsappPreferences(docVal, genVal);
    } catch (err) {
      setNotifDocumentos(prevDoc);
      setNotifGeneracion(prevGen);
      toast.error("Error al guardar preferencias de WhatsApp");
    }
  };

  const guardarDestino = async (valor: string) => {
    setGuardandoDestino(true);
    setDestinoError(null);
    try {
      const res = await sriClient.updateWhatsappDestino(valor);
      setDestino(res.destino || "");
      setDestinoGuardado(res.destino || "");
      toast.success(res.destino ? `Los avisos llegarán al ${res.destino}` : "Los avisos llegarán a tu propio chat");
    } catch (err: unknown) {
      setDestinoError(err instanceof Error ? err.message : "No se pudo guardar el número. Inténtalo de nuevo.");
    } finally {
      setGuardandoDestino(false);
    }
  };

  const handleSendTestNotification = async () => {
    try {
      setActionMsg(null);
      const res = await sriClient.sendWhatsappTest();
      if (res.success) {
        setActionMsg(res.message || "Notificación de prueba enviada.");
        const notifyMsg: WaMessage = {
          id: Math.random().toString(),
          sender: "in",
          time: getWaTime(),
          html: res.content?.replace(/\n/g, "<br/>") || res.message,
        };
        setWaMessages((prev) => [...prev, notifyMsg]);
      }
    } catch (err: any) {
      setActionMsg(err.message || "Error al enviar notificación.");
    }
  };

  const handleWaSend = async (text: string) => {
    if (!text.trim()) return;
    setShowQuickReplies(false);
    const userMsg: WaMessage = {
      id: Math.random().toString(),
      sender: "out",
      text,
      time: getWaTime(),
    };
    setWaMessages((prev) => [...prev, userMsg]);
    setWaInput("");
    setWaTyping(true);

    try {
      const history = waMessages
        .filter((m) => m.text || m.html)
        .slice(-10)
        .map((m) => ({
          role: (m.sender === "out" ? "user" : "assistant") as "user" | "assistant",
          content: m.text || (m.html ? m.html.replace(/<[^>]+>/g, " ") : ""),
        }));
      const res = await sriClient.chat(text, history);
      setWaTyping(false);
      if (res?.html) {
        setWaMessages((prev) => [
          ...prev,
          {
            id: Math.random().toString(),
            sender: "in",
            time: res.time || getWaTime(),
            html: res.html,
          },
        ]);
      }
    } catch (err: any) {
      setWaTyping(false);
      setWaMessages((prev) => [
        ...prev,
        {
          id: Math.random().toString(),
          sender: "in",
          text: `Error al consultar asistente: ${err.message || "sin conexión"}`,
          time: getWaTime(),
        },
      ]);
    }
  };

  const status = estadoConfig[waEstado] || estadoConfig.DESCONECTADO;

  if (!sriClient.isAuthenticated()) {
    return (
      <div className="bg-amber-50 border border-amber-200 text-amber-800 text-sm rounded-xl px-4 py-3">
        Inicia sesión para configurar acceso móvil y WhatsApp.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {actionMsg && (
        <div className="bg-sky-50 border border-sky-200 text-brand-sky text-sm rounded-xl px-4 py-3">
          {actionMsg}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_320px] gap-5">
        <div className="flex flex-col gap-5">
          {/* Acceso móvil */}
          <section className="bg-white border border-brand-gray-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-brand-gray-100 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-[13px] font-bold text-brand-gray-700 uppercase tracking-wide">
                  Acceso móvil
                </h3>
                <p className="text-[11px] text-brand-gray-500 mt-0.5">
                  Escanea el QR para iniciar sesión en tu celular sin contraseña.
                </p>
              </div>
            </div>
            <div className="p-5 flex flex-col sm:flex-row gap-5 items-center">
              <div className="flex-1 text-sm text-brand-gray-600 space-y-2">
                <p>
                  El código sirve una sola vez y vence en 10 minutos. No lo compartas: abre tu sesión en el celular.
                </p>
                {mobileUrl && (
                  <p className="text-[11px] font-mono text-brand-gray-400 bg-brand-gray-50 border border-brand-gray-100 rounded-lg px-3 py-2 break-all">
                    {mobileUrl}
                  </p>
                )}
              </div>
              <div className="shrink-0 bg-brand-gray-50 border border-brand-gray-200 rounded-xl p-3">
                {loadingMobile ? (
                  <div className="w-40 h-40 flex items-center justify-center text-xs text-brand-gray-400">
                    Generando QR…
                  </div>
                ) : mobileQr ? (
                  <img src={mobileQr} alt="QR acceso móvil" className="w-40 h-40 block" />
                ) : (
                  <div className="w-40 h-40 flex items-center justify-center text-xs text-brand-gray-400 text-center px-3">
                    No se pudo generar el QR
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* WhatsApp */}
          <section className="bg-white border border-brand-gray-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-brand-gray-100 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-[13px] font-bold text-brand-gray-700 uppercase tracking-wide">
                  WhatsApp
                </h3>
                <p className="text-[11px] text-brand-gray-500 mt-0.5">
                  Recibe en tu celular los avisos de la empresa seleccionada.
                </p>
              </div>
              <span className={`text-[10px] font-bold uppercase px-2.5 py-1 rounded-full shrink-0 ${status.bg} ${status.color}`}>
                {status.label}
              </span>
            </div>

            <div className="p-5">
              <div className="flex flex-col gap-4">
                {!permitido && waEstado !== "CONECTADO" && (
                  <p className="text-sm text-brand-gray-600">ATI Básico no incluye notificaciones por WhatsApp.</p>
                )}

                {!servicioDisponible && waEstado !== "DESCONECTADO" && (
                  <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
                    El servicio de WhatsApp no responde. No recibirás avisos hasta que se recupere.
                  </p>
                )}

                {permitido && waEstado === "DESCONECTADO" && (
                  <div className="flex flex-col items-start gap-3">
                    <p className="text-sm text-brand-gray-600">
                      Vincula el WhatsApp de esta empresa con un código QR, igual que en WhatsApp Web. Después podrás elegir qué número recibe los avisos.
                    </p>
                    <button
                      type="button"
                      onClick={handleConnectWa}
                      disabled={loadingWa}
                      className="bg-brand-red hover:bg-brand-red-bright text-white text-sm font-semibold px-4 py-2 rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      Generar código QR
                    </button>
                  </div>
                )}

                {permitido && waEstado === "VINCULANDO" && (
                  <div className="flex flex-col sm:flex-row gap-5 items-center">
                    <div className="flex-1 flex flex-col gap-3 text-sm text-brand-gray-600">
                      <ol className="list-decimal pl-5 space-y-1.5">
                        <li>Abre WhatsApp en el celular de la empresa.</li>
                        <li>Entra en Ajustes → Dispositivos vinculados.</li>
                        <li>Elige Vincular un dispositivo y escanea el código.</li>
                      </ol>
                      <p className="text-[11px] text-brand-gray-500">El código se renueva solo. Deja esta página abierta hasta terminar.</p>
                      <button
                        type="button"
                        onClick={confirmDisconnectWa}
                        disabled={loadingWa}
                        className="self-start text-xs font-semibold text-brand-gray-600 hover:underline cursor-pointer disabled:opacity-50"
                      >
                        Cancelar vinculación
                      </button>
                    </div>
                    <div className="bg-white p-3 rounded-xl border border-brand-gray-200 shrink-0">
                      {waQr ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={waQr} alt="Código QR para vincular WhatsApp" className="w-56 h-56 block" />
                      ) : (
                        <div role="status" className="w-56 h-56 flex items-center justify-center text-xs text-brand-gray-500 text-center px-3">
                          Preparando el código QR…
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {waEstado === "CONECTADO" && (
                  <div className="flex flex-col gap-4">
                    <div className="flex items-center justify-between bg-success-pale border border-emerald-100 rounded-xl px-4 py-3">
                      <div>
                        <p className="text-[10px] text-success font-semibold uppercase">Número vinculado</p>
                        <p className="text-sm font-bold text-success font-mono mt-0.5">{waNumero}</p>
                      </div>
                    </div>

                    {!canalActivo && (
                      <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
                        El canal WhatsApp está apagado: no recibirás avisos hasta que lo actives en la pestaña Notificaciones.
                      </p>
                    )}

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        guardarDestino(destino);
                      }}
                      className="flex flex-col gap-2 border-t border-brand-gray-100 pt-3"
                    >
                      <label htmlFor="wa-destino" className="text-[11px] font-semibold text-brand-gray-500 uppercase">
                        Número que recibe los avisos
                      </label>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          id="wa-destino"
                          type="tel"
                          autoComplete="off"
                          placeholder="09XXXXXXXX"
                          value={destino}
                          onChange={(e) => {
                            setDestino(e.target.value);
                            setDestinoError(null);
                          }}
                          aria-invalid={!!destinoError}
                          aria-describedby={destinoError ? "wa-destino-error wa-destino-ayuda" : "wa-destino-ayuda"}
                          className="flex-1 min-w-0 border border-brand-gray-200 rounded-lg px-3 py-2 text-sm text-brand-gray-700 focus:border-brand-red focus:outline-none focus:ring-2 focus:ring-brand-red/20"
                        />
                        <button
                          type="submit"
                          disabled={guardandoDestino || destino.trim() === destinoGuardado}
                          className="border border-brand-gray-200 text-brand-gray-700 text-sm font-semibold px-4 py-2 rounded-lg hover:bg-brand-gray-50 cursor-pointer disabled:opacity-50 disabled:cursor-default"
                        >
                          {guardandoDestino ? "Guardando…" : "Guardar número"}
                        </button>
                      </div>
                      {destinoError && (
                        <p id="wa-destino-error" role="alert" className="text-xs text-brand-red">{destinoError}</p>
                      )}
                      <p id="wa-destino-ayuda" className="text-xs text-brand-gray-500">
                        {destinoGuardado
                          ? `Los avisos salen del número vinculado y llegan al ${destinoGuardado}.`
                          : "Ahora llegan a tu propio chat, que normalmente no suena. Escribe otro número para que suenen."}
                      </p>
                      {destinoGuardado && (
                        <button
                          type="button"
                          onClick={() => guardarDestino("")}
                          disabled={guardandoDestino}
                          className="self-start text-xs font-semibold text-brand-gray-600 hover:underline cursor-pointer disabled:opacity-50"
                        >
                          Usar mi propio chat
                        </button>
                      )}
                    </form>

                    <div className="flex flex-col gap-2 border-t border-brand-gray-100 pt-3">
                      <p className="text-[11px] font-semibold text-brand-gray-500 uppercase">Qué avisos recibir</p>
                      <label className="flex items-start gap-2.5 text-sm text-brand-gray-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={notifDocumentos}
                          onChange={(e) => handleUpdatePreferences(e.target.checked, notifGeneracion)}
                          className="accent-brand-red mt-0.5"
                        />
                        <span>Resultado de las descargas de comprobantes del SRI</span>
                      </label>
                      <label className="flex items-start gap-2.5 text-sm text-brand-gray-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={notifGeneracion}
                          onChange={(e) => handleUpdatePreferences(notifDocumentos, e.target.checked)}
                          className="accent-brand-red mt-0.5"
                        />
                        <span>Alertas de riesgo tributario alto</span>
                      </label>
                    </div>

                    <div className="flex gap-2 flex-wrap">
                      <button
                        onClick={handleSendTestNotification}
                        className="flex-1 min-w-[140px] border border-brand-gray-200 text-brand-gray-700 text-sm font-semibold px-4 py-2 rounded-lg hover:bg-brand-gray-50 cursor-pointer"
                      >
                        Enviar prueba
                      </button>
                      <button
                        onClick={handleDisconnectWa}
                        disabled={loadingWa}
                        className="border border-brand-red-pale text-brand-red text-sm font-semibold px-4 py-2 rounded-lg hover:bg-brand-red-subtle cursor-pointer disabled:opacity-50"
                      >
                        Desvincular
                      </button>
                    </div>
                  </div>
                )}
              </div>

            </div>
          </section>
        </div>

        {/* Vista previa chat */}
        <section className="bg-white border border-brand-gray-200 rounded-xl overflow-hidden flex flex-col h-fit xl:sticky xl:top-6">
          <div className="px-4 py-3 border-b border-brand-gray-100 bg-[#075e54] text-white">
            <p className="text-xs font-bold">Asistente IA</p>
            <p className="text-[10px] text-white/70">Prueba el asistente aquí. No responde por WhatsApp.</p>
          </div>
          <div
            ref={waBodyRef}
            className="flex-1 min-h-[280px] max-h-[360px] overflow-y-auto px-3 py-3 flex flex-col gap-2 bg-[#e5ddd5]"
          >
            {waMessages.length === 0 && !waTyping && (
              <div className="self-center text-center text-[11px] text-brand-gray-500 px-4 py-8">
                Envía un mensaje o una notificación de prueba para iniciar la conversación.
              </div>
            )}
            {waMessages.map((msg) => {
              const isIn = msg.sender === "in";
              return (
                <div
                  key={msg.id}
                  className={`max-w-[90%] px-2.5 py-1.5 rounded-lg text-xs leading-relaxed shadow-sm ${
                    isIn
                      ? "self-start bg-white rounded-tl-none text-brand-gray-800"
                      : "self-end bg-[#dcf8c6] rounded-tr-none text-brand-gray-800"
                  }`}
                >
                  {msg.html ? (
                    <div
                      className="[&>strong]:font-bold"
                      dangerouslySetInnerHTML={{ __html: sanitizeHtml(msg.html) }}
                    />
                  ) : (
                    msg.text
                  )}
                  <span className="text-[9px] text-brand-gray-400 float-right ml-2 mt-1">{msg.time}</span>
                </div>
              );
            })}
            {waTyping && (
              <div className="self-start bg-white rounded-lg px-3 py-2 text-xs text-brand-gray-400">
                escribiendo…
              </div>
            )}
            {showQuickReplies && !waTyping && (
              <div className="flex flex-col gap-1.5 mt-1">
                {["¿Cuánto debo pagar de IVA?", "¿Cuáles son mis obligaciones?"].map((q) => (
                  <button
                    key={q}
                    onClick={() => handleWaSend(q)}
                    className="bg-white hover:bg-brand-gray-50 text-[#075e54] text-[11px] font-semibold py-2 rounded-lg border border-brand-gray-200 cursor-pointer"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="p-2 border-t border-brand-gray-100 flex gap-2 bg-white">
            <input
              className="flex-1 border border-brand-gray-200 rounded-full px-3 py-2 text-xs outline-none focus:border-brand-red"
              placeholder="Escribe al asistente…"
              value={waInput}
              onChange={(e) => setWaInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleWaSend(waInput)}
            />
            <button
              onClick={() => handleWaSend(waInput)}
              className="w-9 h-9 rounded-full bg-[#25d366] text-white flex items-center justify-center cursor-pointer hover:bg-[#1ebd59] shrink-0"
            >
              <Send className="w-3.5 h-3.5" strokeWidth={2.5} />
            </button>
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={showDisconnectConfirm}
        title="Desvincular WhatsApp"
        message="¿Desvincular WhatsApp de este emisor?"
        confirmLabel="Desvincular"
        variant="danger"
        loading={loadingWa}
        onConfirm={confirmDisconnectWa}
        onCancel={() => setShowDisconnectConfirm(false)}
      />
    </div>
  );
}
