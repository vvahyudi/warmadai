import { createFileRoute } from "@tanstack/react-router";
import { PurchasesWorkspace } from "#/components/ops/PurchasesWorkspace";

export const Route = createFileRoute("/_juragan/juragan/kulakan")({
	component: JuraganKulakanPage,
});

function JuraganKulakanPage() {
	const { session } = Route.useRouteContext();
	return <PurchasesWorkspace role={session.role} />;
}
