import { createBrowserRouter, RouterProvider } from "react-router-dom";
import { ThemeProvider } from "./theme.jsx";
import { UserCard } from "./components/UserCard.jsx";
import { Nav } from "./components/Nav.jsx";

const router = createBrowserRouter([
  {
    path: "/",
    element: (
      <>
        <Nav />
        <UserCard />
      </>
    ),
  },
]);

export function App() {
  return (
    <ThemeProvider theme={{ accent: "#b4532a", name: "terracotta" }}>
      <RouterProvider router={router} />
    </ThemeProvider>
  );
}
