import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { devtools } from "@tanstack/devtools-vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const config = defineConfig({
	resolve: {
		tsconfigPaths: true,
		dedupe: ["react", "react-dom"],
	},
	environments: {
		client: {
			build: {
				rolldownOptions: {
					output: {
						codeSplitting: {
							groups: [
								{
									name: "vendor-react",
									test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/,
								},
								{
									name: "vendor-tanstack",
									test: /[\\/]node_modules[\\/]@tanstack[\\/]/,
								},
								{
									name: "vendor-ui",
									test: /[\\/]node_modules[\\/](lucide-react|clsx|tailwind-merge|idb|zod)[\\/]/,
								},
							],
						},
					},
				},
			},
		},
	},
	plugins: [
		devtools(),
		cloudflare({ viteEnvironment: { name: "ssr" } }),
		tailwindcss(),
		tanstackStart(),
		viteReact(),
	],
});

export default config;
