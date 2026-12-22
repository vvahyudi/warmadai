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
	optimizeDeps: {
		include: [
			"react",
			"react-dom",
			"react/jsx-runtime",
			"react/jsx-dev-runtime",
			"@tanstack/react-query",
			"@tanstack/react-router",
			"@tanstack/react-router-ssr-query",
			"@tanstack/react-table",
			"lucide-react",
			"@ui-sdk/react/alert-dialog",
			"@ui-sdk/react/button",
			"@ui-sdk/react/checkbox",
			"@ui-sdk/react/dialog",
			"@ui-sdk/react/drawer",
			"@ui-sdk/react/field",
			"@ui-sdk/react/input",
			"@ui-sdk/react/segmented-control",
			"@ui-sdk/react/select",
			"@ui-sdk/react/tabs",
		],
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
									test: /[\\/]node_modules[\\/](@ui-sdk|lucide-react|clsx|tailwind-merge|idb|zod)[\\/]/,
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
