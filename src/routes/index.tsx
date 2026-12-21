import { createFileRoute, redirect } from "@tanstack/react-router";
import { getSessionFn } from "#/server/fn/auth.fn";

export const Route = createFileRoute("/")({
	beforeLoad: async () => {
		const session = await getSessionFn();
		if (!session) {
			throw redirect({ to: "/login" });
		}
		if (session.role === "JURAGAN") {
			throw redirect({ to: "/juragan" });
		}
		throw redirect({ to: "/kasir" });
	},
	component: () => null,
});
