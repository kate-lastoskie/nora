import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { useTheme } from "../theme.jsx";

/** Needs all three: a QueryClient, a theme, and a router for <Link>. */
export function UserCard() {
  const theme = useTheme();
  const { data, isPending } = useQuery({
    queryKey: ["user"],
    queryFn: async () => ({ name: "Ada Lovelace", role: "Analyst" }),
  });

  return (
    <div
      data-testid="user-card"
      style={{ border: `2px solid ${theme.accent}`, borderRadius: 12, padding: 16, maxWidth: 280 }}
    >
      <strong>{isPending ? "Loading…" : data.name}</strong>
      <div>{data?.role}</div>
      <Link to="/users/ada" style={{ color: theme.accent }}>
        Profile
      </Link>
      <div style={{ fontSize: 12, opacity: 0.6 }}>theme: {theme.name}</div>
    </div>
  );
}
