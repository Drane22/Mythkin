// 16px sprites share the square grid of the meadow.
const sprites = {
  monster: <>
    <path fill="#ffaa53" d="M0 1h2v2h3v4H1V5H0zM16 1h-2v2h-3v4h4V5h1z"/>
    <path fill="#fff3ad" d="M0 1h2v3H0zM14 1h2v3h-2z"/>
    <path fill="#a16bee" d="M5 3h6v1h2v2h2v7h-2v2h-2v-1H5v1H3v-2H1V6h2V4h2z"/>
    <path fill="#dcb5ff" d="M5 3h6v1h2v2h1v4h-2v2H4v-2H2V6h1V4h2z"/>
    <path fill="#281c48" d="M4 7h2v3H4zM10 7h2v3h-2zM7 10h2v1H7z"/>
    <path fill="#fff6d9" d="M5 4h3v1H5zM5 11h1v2H5zM10 11h1v2h-1z"/>
    <path fill="#ff839d" d="M2 10h2v1H2zM12 10h2v1h-2z"/>
  </>,
  pack: <>
    <path fill="#ae81ff" d="M2 0h12v16H2z"/><path fill="#6745b4" d="M2 2h12v2H2zM2 12h12v2H2zM12 4h2v8h-2z"/>
    <path fill="#ffda7c" d="M7 4h2v2h1v1h2v2h-2v1H9v2H7v-2H6V9H4V7h2V6h1zM2 0h12v1H2zM2 15h12v1H2z"/>
    <path fill="#fff" d="M7 7h2v2H7zM3 4h1v2H3z"/>
  </>,
  album: <>
    <path fill="#478d95" d="M3 1h11v14H2v-1H1V3h1V2h1z"/>
    <path fill="#89e3c8" d="M4 1h10v10H4z"/><path fill="#fff2c1" d="M3 12h10v2H3z"/>
    <path fill="#276479" d="M7 4h4v4H7zM4 1h1v10H4z"/><path fill="#ffd070" d="M8 3h2v6H8zM6 5h6v2H6zM9 13h2v3H9z"/>
  </>,
  dice: <path fillRule="evenodd" d="M3 1h10v1h1v1h1v10h-1v1h-1v1H3v-1H2v-1H1V3h1V2h1zM4 4v2h2V4zM10 4v2h2V4zM7 7v2h2V7zM4 10v2h2v-2zM10 10v2h2v-2z"/>,
  stars: <path d="M5 3h2v3h1v2h3v2H8v2H7v3H5v-3H4v-2H1V8h3V6h1zM12 0h1v2h2v1h-2v2h-1V3h-2V2h2zM13 11h1v1h1v1h-1v1h-1v-1h-1v-1h1z"/>,
  muted: <path d="M1 6h3V5h1V4h1V3h2v10H6v-1H5v-1H4v-1H1zM10 6h2v1h1V6h2v2h-1v1h1v2h-2v-1h-1v1h-2V9h1V8h-1z"/>,
  sound: <path d="M1 6h3V5h1V4h1V3h2v10H6v-1H5v-1H4v-1H1zM10 6h1v1h1v2h-1v1h-1zM12 3h1v1h1v2h1v4h-1v2h-1v1h-1v-2h1V5h-1z"/>,
  feed: <>
    <path fill="#80de97" d="M8 5V2h2V1h4v2h-2v1H9v2z"/>
    <path fill="#ff646f" d="M3 5h4v1h2V5h4v1h1v1h1v4h-1v2h-1v1h-1v1H9v-1H7v1H4v-1H3v-1H2v-2H1V7h1V6h1z"/>
    <path fill="#fff5c4" d="M3 8h1V7h2v1H5v2H3z"/>
  </>,
  fuse: <>
    <path fill="#c7a5ff" d="M3 2h5v2H4v2H2v4h2v2h4v2H3v-2H1v-2H0V6h1V4h2zM8 5h1v2h1v3H8z"/>
    <path fill="#7cead9" d="M8 2h5v2h2v2h1v4h-1v2h-2v2H8v-2h4v-2h2V6h-2V4H8zM8 5H7v2H6v3h2z"/>
  </>,
  reroll: <path d="M5 2h6v1h2v1h1V2h2v6h-6V6h3V5h-2V4H5v1H3v2H1V5h1V4h1V3h2zM0 8h6v2H3v1h2v1h6v-1h2V9h2v2h-1v1h-1v1h-2v1H5v-1H3v-1H2v2H0z"/>,
  card: <path fillRule="evenodd" d="M2 3h1v10h8v2H2V3zm3-2h10v11H5zm4 1v2H8v1H6v2h2v1h1v2h2V8h1V7h2V5h-2V4h-1V2z"/>,
  star: <path d="M7 1h2v2h1v2h5v2h-1v1h-1v1h-1v3h1v3h-2v-1H9v-1H7v1H5v1H3v-3h1V9H3V8H2V7H1V5h5V3h1z"/>,
};
export function Icon({ name }: { name: keyof typeof sprites }) {
  return <svg className="sprite" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor" shapeRendering="crispEdges">{sprites[name]}</svg>;
}
