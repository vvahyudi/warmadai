import { createFileRoute } from "@tanstack/react-router";
import { CatalogWorkspace } from "#/components/ops/CatalogWorkspace";

export const Route = createFileRoute("/_juragan/juragan/katalog")({
	component: JuraganKatalogPage,
});

function JuraganKatalogPage() {
	const { session } = Route.useRouteContext();
	return <CatalogWorkspace role={session.role} />;
}
