import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Dot Duel — Multiplayer Dots & Boxes",
    short_name: "Dot Duel",
    description:
      "Tactical Dots & Boxes strategy game with local pass-and-play, 4 AI difficulties, real-time online rooms, and replay.",
    start_url: "/",
    display: "standalone",
    background_color: "#10131C",
    theme_color: "#10131C",
    icons: [
      {
        src: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 192 192'><rect width='192' height='192' rx='36' fill='%2310131C'/><rect x='46' y='46' width='100' height='100' rx='10' fill='%235EE0E9' fill-opacity='0.2' stroke='%235EE0E9' stroke-width='10'/><circle cx='46' cy='46' r='14' fill='%23F4F6FC'/><circle cx='146' cy='46' r='14' fill='%23F4F6FC'/><circle cx='46' cy='146' r='14' fill='%23F4F6FC'/><circle cx='146' cy='146' r='14' fill='%23FF7D9D'/></svg>",
        sizes: "192x192",
        type: "image/svg+xml",
      },
    ],
  };
}
