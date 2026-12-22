import React from "react";
import { base } from "./session.js";
export function PublicLinks() {
  return (
    <nav className="public-links" aria-label="Información y soporte">
      <a href={`${base}/privacy`} target="_blank" rel="noopener noreferrer">
        Privacidad
      </a>
      <a href={`${base}/support`} target="_blank" rel="noopener noreferrer">
        Soporte
      </a>
    </nav>
  );
}
