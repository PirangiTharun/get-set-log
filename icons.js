const paths = {
  overview:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  history:'<path d="M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v5l3 2"/>',
  library:'<rect x="3" y="4" width="4" height="16" rx="1"/><path d="M10 4v16m4-15 4-1 3 15-4 1z"/>',
  trend:'<path d="M3 17l6-6 4 4 8-9m-6 0h6v6"/>',
  chart:'<path d="M3 3v17h18M7 15l4-5 4 2 5-7"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',
  dumbbell:'<g transform="rotate(-35 12 12)"><path d="M8 12h8"/><rect x="5" y="6" width="3.5" height="12" rx="1"/><rect x="15.5" y="6" width="3.5" height="12" rx="1"/><path d="M3 9v6m18-6v6"/></g>',
  weight:'<path d="M7 8h10l4 12H3z"/><circle cx="12" cy="6" r="3"/>',
  layers:'<path d="m3 8 9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5"/>',
  flame:'<path d="M13 2c1 5-3 6-2 10 2-1 3-3 4-5 5 5 6 12-1 15 1-4-2-6-3-7 0 3-3 4-2 7C1 18 3 11 7 7c0 3 1 4 2 4 0-3 3-6 4-9z"/>',
  medal:'<circle cx="12" cy="9" r="6"/><path d="m8 14-2 7 6-3 6 3-2-7"/>',
  settings:'<path d="m10 3-.7 2.5-2 .9-2.4-.6-2 3.4 1.8 1.8v2l-1.8 1.8 2 3.4 2.4-.6 2 .9L10 21h4l.7-2.5 2-.9 2.4.6 2-3.4-1.8-1.8v-2l1.8-1.8-2-3.4-2.4.6-2-.9L14 3z"/><circle cx="12" cy="12" r="3"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',close:'<path d="m6 6 12 12m0-12L6 18"/>',
  down:'<path d="m6 9 6 6 6-6"/>', right:'<path d="m9 6 6 6-6 6"/>',
  check:'<path d="m4 12 5 5L20 6"/>',star:'<path d="m12 3 2.8 5.8 6.4.9-4.6 4.5 1.1 6.4-5.7-3-5.7 3 1.1-6.4-4.6-4.5 6.4-.9z"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  search:'<circle cx="10" cy="10" r="6.5"/><path d="m15 15 6 6"/>',
  device:'<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M9 21h6m-3-4v4"/>',
  cloud:'<path d="M6 18h12a4.5 4.5 0 1 0-.3-9A6.5 6.5 0 0 0 5 9a4.5 4.5 0 0 0 1 9z"/>',
  trash:'<path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>',
  pencil:'<path d="m3 21 5-1L21 7l-4-4L4 16zM14 6l4 4"/>',
  copy:'<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V3H3v13h5"/>',
  menu:'<path d="M3 6h18M3 12h18M3 18h18"/>',
  book:'<path d="M5 3h14v18H6a2 2 0 0 1-2-2V5a2 2 0 0 1 1-2zM4 17h15M8 7h7"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-11v2"/>',
  bolt:'<path d="M13 2 4 14h7l-1 8 10-13h-8z"/>',
  list:'<path d="M8 6h13M8 12h13M8 18h13M3 6h.1M3 12h.1M3 18h.1"/>',
  filter:'<path d="M3 7h18M6 12h12m-9 5h6"/>',
  user:'<circle cx="12" cy="8" r="3.5"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/>'
};
export function icon(name,size=20){return '<svg class="icon" aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">'+(paths[name]||paths.dumbbell)+'</svg>'}
const equipment={
 barbell:'<path d="M8 23h43m-33-4h20m-20 8h20"/><rect x="12" y="11" width="5" height="23" rx="2"/><rect x="6" y="16" width="4" height="14" rx="1.5"/><rect x="37" y="11" width="5" height="23" rx="2"/><rect x="44" y="16" width="4" height="14" rx="1.5"/>',
 dumbbell:'<path d="M19 20h16v5H19z"/><path d="m7 17 5-5h6l4 5v11l-5 5h-6l-4-5zM33 15l5-5h6l5 5v12l-5 5h-6l-5-5zM11 14l5 5v12m21-19 6 5v13M8 18l8 2 5-3m14-1 8 2 5-3"/>',
 cable:'<path d="M26 4v8m-3 0h6l2 4-4 3-5-3zM25 19 8 30q-3 3 1 5l17-9 18 9q5 0 3-5L28 19m-16 9 3 5m25-5-3 5"/>',
 plate:'<ellipse cx="24" cy="23" rx="14" ry="17"/><ellipse cx="26" cy="23" rx="12" ry="16"/><ellipse cx="27" cy="23" rx="3.5" ry="5"/><path d="M31 8q13 1 11 17-1 12-13 14M23 12l3-1m5 23-3 1"/>',
 body:'<path d="M9 32h35M16 28l9-11 9 6 7 6M20 23l9 5h8m-14-9-8-4-8 8"/><circle cx="12" cy="11" r="4"/>',
 cardio:'<path d="M8 31h38l-5 5H7zM28 30l9-20h8m-12 8 11 1M15 30l4-11h9"/>'
};
export function art(type){return '<svg aria-hidden="true" class="equipment" viewBox="0 0 54 44" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><g transform="rotate(-16 27 22)">'+(equipment[type]||equipment.plate)+'</g></svg>'}
