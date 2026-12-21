import { useQuery } from "@tanstack/react-query";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { Delete, KeyRound, ShieldCheck, Store } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
	Button,
	Card,
	ErrorPanel,
	LoadingPanel,
	ThemeSwitch,
} from "#/components/ui";
import {
	getSessionFn,
	listLoginProfilesFn,
	loginPinFn,
} from "#/server/fn/auth.fn";

export const Route = createFileRoute("/login")({
	beforeLoad: async () => {
		const session = await getSessionFn();
		if (session) {
			throw redirect({
				to: session.role === "JURAGAN" ? "/juragan" : "/kasir",
			});
		}
	},
	component: LoginPage,
});

function LoginPage() {
	const navigate = useNavigate();
	const [selectedUsername, setSelectedUsername] = useState<string>("");
	const [pin, setPin] = useState<string>("");
	const [errorMsg, setErrorMsg] = useState<string | null>(null);
	const [isSubmitting, setIsSubmitting] = useState(false);

	const { data, isLoading, error, refetch } = useQuery({
		queryKey: ["auth", "login-profiles"],
		queryFn: () => listLoginProfilesFn(),
		staleTime: 0,
	});

	useEffect(() => {
		if (!selectedUsername && data?.profiles && data.profiles.length > 0) {
			setSelectedUsername(data.profiles[0].username);
		}
	}, [data, selectedUsername]);

	const handleSubmit = useCallback(
		async (pinValue: string) => {
			if (!selectedUsername || pinValue.length !== 6 || isSubmitting) {
				return;
			}
			setIsSubmitting(true);
			setErrorMsg(null);
			try {
				const session = await loginPinFn({
					data: { username: selectedUsername, pin: pinValue },
				});
				await navigate({
					to: session.role === "JURAGAN" ? "/juragan" : "/kasir",
				});
			} catch (err) {
				setErrorMsg(
					err instanceof Error ? err.message : "PIN salah atau gagal masuk.",
				);
				setPin("");
			} finally {
				setIsSubmitting(false);
			}
		},
		[isSubmitting, navigate, selectedUsername],
	);

	const appendDigit = useCallback(
		(digit: string) => {
			if (isSubmitting) return;
			setErrorMsg(null);
			setPin((prev) => {
				if (prev.length >= 6) return prev;
				const next = prev + digit;
				if (next.length === 6) {
					void handleSubmit(next);
				}
				return next;
			});
		},
		[handleSubmit, isSubmitting],
	);

	const backspace = useCallback(() => {
		if (isSubmitting) return;
		setPin((prev) => prev.slice(0, -1));
	}, [isSubmitting]);

	useEffect(() => {
		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key >= "0" && e.key <= "9") {
				appendDigit(e.key);
			} else if (e.key === "Backspace") {
				backspace();
			} else if (e.key === "Enter" && pin.length === 6) {
				void handleSubmit(pin);
			}
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [appendDigit, backspace, handleSubmit, pin]);

	const selectedProfile = data?.profiles.find(
		(p) => p.username === selectedUsername,
	);

	return (
		<div className="flex min-h-dvh flex-col bg-[var(--bg-canvas)]">
			<header className="border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-3">
				<div className="mx-auto flex max-w-4xl items-center justify-between gap-3">
					<div className="flex items-center gap-2.5">
						<div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--brand-primary)] text-sm font-bold tracking-wider text-white">
							W
						</div>
						<div>
							<p className="text-base font-bold tracking-tight text-[var(--ink-primary)]">
								WARMADAI
							</p>
							<p className="text-xs text-[var(--ink-muted)]">
								{data?.storeName ?? "POS & Buku Kas Warung Madura 24 Jam"}
							</p>
						</div>
					</div>
					<ThemeSwitch />
				</div>
			</header>

			<main className="mx-auto flex w-full max-w-4xl flex-1 items-center justify-center px-4 py-8">
				{isLoading ? (
					<div className="w-full max-w-md">
						<LoadingPanel label="Memuat daftar profil penjaga dan juragan..." />
					</div>
				) : error ? (
					<div className="w-full max-w-md">
						<ErrorPanel
							message={
								error instanceof Error ? error.message : "Koneksi bermasalah"
							}
							onRetry={() => void refetch()}
						/>
					</div>
				) : (
					<div className="grid w-full grid-cols-1 gap-6 md:grid-cols-12">
						<Card className="flex flex-col justify-between gap-5 md:col-span-5">
							<div>
								<h1 className="text-xl font-bold text-[var(--ink-primary)]">
									Pilih Profil Tugas
								</h1>
								<p className="mt-1 text-sm text-[var(--ink-muted)]">
									Setiap shift, penjualan, dan bon pribadi tercatat atas nama
									akun yang masuk.
								</p>

								<div className="mt-4 flex flex-col gap-2.5">
									{(data?.profiles ?? []).map((profile) => {
										const active = profile.username === selectedUsername;
										return (
											<button
												key={profile.id}
												type="button"
												onClick={() => {
													setSelectedUsername(profile.username);
													setPin("");
													setErrorMsg(null);
												}}
												aria-pressed={active}
												className={`flex min-h-14 w-full items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-left transition-colors ${
													active
														? "border-[var(--brand-primary)] bg-[var(--brand-tint)]"
														: "border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)]"
												}`}
											>
												<div className="min-w-0">
													<p className="truncate text-sm font-bold text-[var(--ink-primary)]">
														{profile.displayName}
													</p>
													<p className="text-xs text-[var(--ink-muted)]">
														@{profile.username}
													</p>
												</div>
												<span
													className={`inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold ${
														profile.role === "JURAGAN"
															? "bg-[var(--brand-primary)] text-white"
															: "bg-[var(--bg-subtle)] text-[var(--ink-primary)]"
													}`}
												>
													{profile.role === "JURAGAN" ? (
														<ShieldCheck
															className="h-3.5 w-3.5"
															aria-hidden="true"
														/>
													) : (
														<Store className="h-3.5 w-3.5" aria-hidden="true" />
													)}
													{profile.role === "JURAGAN" ? "Juragan" : "Penjaga"}
												</span>
											</button>
										);
									})}
								</div>
							</div>

							{import.meta.env.DEV ? (
								<div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3 text-xs text-[var(--ink-muted)]">
									<p className="font-semibold text-[var(--ink-primary)]">
										PIN Awal Mode Pengembangan:
									</p>
									<p className="font-num mt-1">
										Juragan: 123456 | Rohman: 111111 | Fajar: 222222
									</p>
								</div>
							) : null}
						</Card>

						<Card className="flex flex-col justify-between gap-5 md:col-span-7">
							<div>
								<div className="flex items-center justify-between gap-2">
									<div>
										<h2 className="text-lg font-bold text-[var(--ink-primary)]">
											Masukkan PIN 6 Digit
										</h2>
										<p className="text-sm text-[var(--ink-muted)]">
											Akun aktif:{" "}
											<strong className="text-[var(--ink-primary)]">
												{selectedProfile?.displayName ?? "-"}
											</strong>
										</p>
									</div>
									<KeyRound
										className="h-5 w-5 text-[var(--brand-primary-text)]"
										aria-hidden="true"
									/>
								</div>

								<output
									className="mt-5 flex justify-center gap-2.5 sm:gap-3"
									aria-label={`PIN terisi ${pin.length} dari 6 digit`}
								>
									{[0, 1, 2, 3, 4, 5].map((slot) => {
										const filled = slot < pin.length;
										return (
											<div
												key={slot}
												className={`flex h-12 w-11 items-center justify-center rounded-lg border-2 font-num text-xl font-bold sm:h-14 sm:w-12 ${
													filled
														? "border-[var(--brand-primary)] bg-[var(--brand-tint)] text-[var(--brand-primary-text)]"
														: "border-[var(--border-default)] bg-[var(--bg-subtle)] text-transparent"
												}`}
											>
												{filled ? "•" : "0"}
											</div>
										);
									})}
								</output>

								{errorMsg ? (
									<div
										role="alert"
										className="mt-4 rounded-lg border border-[var(--brand-primary)] bg-[var(--danger-bg)] px-3.5 py-2.5 text-sm font-medium text-[var(--danger-text)]"
									>
										{errorMsg}
									</div>
								) : null}

								<div className="mt-5 grid grid-cols-3 gap-2.5">
									{["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
										<button
											key={d}
											type="button"
											disabled={isSubmitting}
											onClick={() => appendDigit(d)}
											className="font-num min-h-14 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-xl font-bold text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] active:scale-[0.98]"
										>
											{d}
										</button>
									))}
									<button
										type="button"
										disabled={isSubmitting}
										onClick={() => setPin("")}
										className="min-h-14 rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] text-sm font-semibold text-[var(--ink-primary)] hover:opacity-90"
									>
										Hapus
									</button>
									<button
										type="button"
										disabled={isSubmitting}
										onClick={() => appendDigit("0")}
										className="font-num min-h-14 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-xl font-bold text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] active:scale-[0.98]"
									>
										0
									</button>
									<button
										type="button"
										disabled={isSubmitting}
										onClick={backspace}
										aria-label="Hapus satu digit terakhir"
										className="inline-flex min-h-14 items-center justify-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--ink-primary)] hover:opacity-90"
									>
										<Delete className="h-5 w-5" aria-hidden="true" />
									</button>
								</div>
							</div>

							<Button
								variant="primary"
								size="lg"
								className="w-full"
								disabled={pin.length !== 6 || isSubmitting}
								onClick={() => void handleSubmit(pin)}
							>
								{isSubmitting ? "Memeriksa PIN..." : "Masuk Sekarang"}
							</Button>
						</Card>
					</div>
				)}
			</main>
		</div>
	);
}
