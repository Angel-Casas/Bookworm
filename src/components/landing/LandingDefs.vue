<script setup lang="ts">
/**
 * The landing page's goldwork catalogue: the key-fret corner every frame is
 * edged with, and the eight charm emblems — SVG symbols, drawn once and used
 * by `<use href="#…">` across the page. Static: no props, no state. Its root
 * takes LandingView's scoped styles (`.defs`, which hides it).
 */
</script>

<template>
  <svg width="0" height="0" class="defs" aria-hidden="true">
    <defs>
      <symbol id="fret" viewBox="0 0 48 48">
        <g fill="none" stroke-linecap="round" stroke-linejoin="round">
          <path
            pathLength="1"
            stroke="#d1921e"
            stroke-width="1.3"
            style="stroke-dasharray: 1; stroke-dashoffset: var(--f1, 0)"
            d="M48 2.5H10.5Q2.5 2.5 2.5 10.5V48"
          />
          <path
            pathLength="1"
            stroke="#8a5f18"
            stroke-width="1"
            style="stroke-dasharray: 1; stroke-dashoffset: var(--f2, 0)"
            d="M48 8.5H14v5.5M8.5 48V14h5.5"
          />
          <path
            pathLength="1"
            stroke="#d1921e"
            stroke-width="1.1"
            style="stroke-dasharray: 1; stroke-dashoffset: var(--f3, 0)"
            d="M14 14h9v6h-5.2v-3.2"
          />
          <path
            pathLength="1"
            stroke="#f0ae2f"
            stroke-width="1"
            style="stroke-dasharray: 1; stroke-dashoffset: var(--f4, 0)"
            d="M25.5 21.5q7 1.8 9.8 8M28 23q3.5-3.2 8-3.4M23 26q-.4 4.8 2.8 8.6"
          />
        </g>
      </symbol>
      <symbol id="em-import" viewBox="0 0 40 48">
        <g
          fill="none"
          stroke="#d1921e"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <circle cx="20" cy="5" r="2.8" />
          <path d="M20 7.8v4.7" />
          <circle cx="20" cy="28" r="15.5" />
        </g>
        <g
          fill="none"
          stroke="#f0ae2f"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <rect x="13.5" y="22" width="13" height="12" rx="1.2" />
          <path d="M17 22v12M20.5 26h4M20.5 29h4" />
        </g>
      </symbol>
      <symbol id="em-read" viewBox="0 0 40 48">
        <g
          fill="none"
          stroke="#d1921e"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <circle cx="20" cy="5" r="2.8" />
          <path d="M20 7.8v4.7" />
          <circle cx="20" cy="28" r="15.5" />
        </g>
        <g
          fill="none"
          stroke="#f0ae2f"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M14.5 26h11l-2.6-6.5h-5.8z M20 26v5.5M16 33.5h8" />
        </g>
      </symbol>
      <symbol id="em-context" viewBox="0 0 40 48">
        <g
          fill="none"
          stroke="#d1921e"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <circle cx="20" cy="5" r="2.8" />
          <path d="M20 7.8v4.7" />
          <circle cx="20" cy="28" r="15.5" />
        </g>
        <g
          fill="none"
          stroke="#f0ae2f"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M14 20.5v15M26 20.5v15M10.5 28q4.75-2.6 9.5 0t9.5 0" />
        </g>
      </symbol>
      <symbol id="em-ink" viewBox="0 0 40 48">
        <g
          fill="none"
          stroke="#d1921e"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <circle cx="20" cy="5" r="2.8" />
          <path d="M20 7.8v4.7" />
          <circle cx="20" cy="28" r="15.5" />
        </g>
        <g
          fill="none"
          stroke="#f0ae2f"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M13.5 34h13M16.5 30v-7.5M20 30V18.5M23.5 30v-6" />
        </g>
      </symbol>
      <symbol id="em-minds" viewBox="0 0 40 48">
        <g
          fill="none"
          stroke="#d1921e"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <circle cx="20" cy="5" r="2.8" />
          <path d="M20 7.8v4.7" />
          <circle cx="20" cy="28" r="15.5" />
        </g>
        <g fill="none" stroke="#f0ae2f" stroke-width="1.4">
          <circle cx="20" cy="20.8" r="2.3" />
          <circle cx="13" cy="25.9" r="2.3" />
          <circle cx="15.7" cy="34.2" r="2.3" />
          <circle cx="24.3" cy="34.2" r="2.3" />
          <circle cx="27" cy="25.9" r="2.3" />
        </g>
        <circle cx="20" cy="28.2" r="1.2" fill="#f0ae2f" />
      </symbol>
      <symbol id="em-ask" viewBox="0 0 40 48">
        <g
          fill="none"
          stroke="#d1921e"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <circle cx="20" cy="5" r="2.8" />
          <path d="M20 7.8v4.7" />
          <circle cx="20" cy="28" r="15.5" />
        </g>
        <path
          d="M15.8 24.5a4.4 4.4 0 1 1 6.9 3.6q-2.7 1.7-2.7 3.9"
          fill="none"
          stroke="#f0ae2f"
          stroke-width="1.7"
          stroke-linecap="round"
        />
        <circle cx="20" cy="35.2" r="1.4" fill="#f0ae2f" />
      </symbol>
      <symbol id="em-price" viewBox="0 0 40 48">
        <g
          fill="none"
          stroke="#d1921e"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <circle cx="20" cy="5" r="2.8" />
          <path d="M20 7.8v4.7" />
          <circle cx="20" cy="28" r="15.5" />
        </g>
        <g fill="none" stroke="#f0ae2f" stroke-width="1.5" stroke-linejoin="round">
          <circle cx="20" cy="28" r="8.2" />
          <rect x="16.6" y="24.6" width="6.8" height="6.8" />
        </g>
      </symbol>
      <symbol id="em-final" viewBox="0 0 40 48">
        <g
          fill="none"
          stroke="#d1921e"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <circle cx="20" cy="5" r="2.8" />
          <path d="M20 7.8v4.7" />
          <circle cx="20" cy="28" r="15.5" />
        </g>
        <path
          d="M27.5 28a7.5 7.5 0 1 1-7.5-7.5 4.5 4.5 0 1 1 0 9 1.9 1.9 0 1 1 0-3.8"
          fill="none"
          stroke="#f0ae2f"
          stroke-width="1.6"
          stroke-linecap="round"
        />
        <circle cx="27.5" cy="28" r="1.5" fill="#f0ae2f" />
      </symbol>
    </defs>
  </svg>
</template>
