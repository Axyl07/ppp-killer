"use client";

import { useEffect } from "react";

const SECONDARY_FONTS_HREF = "/fonts/secondary.css";

export function FontLoader() {
  useEffect(() => {
    if (document.querySelector(`link[href="${SECONDARY_FONTS_HREF}"]`)) return;
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = SECONDARY_FONTS_HREF;
    document.head.appendChild(link);
  }, []);

  return null;
}
