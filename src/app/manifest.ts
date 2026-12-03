import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/", name: "GIU 보드게임", short_name: "GIU", start_url: "/", display: "standalone",
    icons: [192, 512].map(size => ({ src: `/giu-${size}.png`, sizes: `${size}x${size}`, type: "image/png" }))
  };
}
