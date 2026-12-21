import { createFileRoute } from "@tanstack/react-router";
import { OpnameWorkspace } from "#/components/ops/OpnameWorkspace";

export const Route = createFileRoute("/_juragan/juragan/opname")({
	component: JuraganOpnamePage,
});

function JuraganOpnamePage() {
	const { session } = Route.useRouteContext();
	return <OpnameWorkspace role={session.role} currentUserId={session.userId} />;
}
