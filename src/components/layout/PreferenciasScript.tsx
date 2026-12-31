const html = `try{var d=document.documentElement,s=localStorage;if(s.getItem("exa:menu")==="encogido")d.setAttribute("data-menu-encogido","");if(s.getItem("exa:tema")==="oscuro")d.classList.add("dark");}catch(e){}`;

/** Aplica el menú encogido y el tema guardados antes del primer pintado. */
export default function PreferenciasScript() {
  return (
    <script
      type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
