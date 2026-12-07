import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, beforeEach } from "vitest";
import MasterSettingsPage from "../page";
import { ThemeProvider } from "@/context/ThemeContext";

describe("MasterSettingsPage Tabs & Theme Control", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute("data-theme");
  });

  const renderComponent = () => {
    return render(
      <ThemeProvider>
        <MasterSettingsPage />
      </ThemeProvider>,
    );
  };

  it("renders tab navigation with 'Tema e Aparência' and 'Tela do Mestre & Módulos'", () => {
    renderComponent();

    const themeTab = screen.getByRole("tab", { name: /Aparência/i });
    const screenTab = screen.getByRole("tab", { name: /Escudo/i });

    expect(themeTab).toBeInTheDocument();
    expect(screenTab).toBeInTheDocument();
    expect(themeTab).toHaveAttribute("aria-selected", "true");
    expect(screenTab).toHaveAttribute("aria-selected", "false");
  });

  it("switches to 'Tela do Mestre & Módulos' tab when clicked", () => {
    renderComponent();

    const screenTab = screen.getByRole("tab", { name: /Escudo/i });
    fireEvent.click(screenTab);

    expect(screenTab).toHaveAttribute("aria-selected", "true");
    const themeTab = screen.getByRole("tab", { name: /Aparência/i });
    expect(themeTab).toHaveAttribute("aria-selected", "false");
  });

  it("provides vertical scroll container (overflow-y-auto) to prevent clipping in settings and theme tab", () => {
    const { container } = renderComponent();

    const scrollContainer = container.querySelector(".overflow-y-auto");
    expect(scrollContainer).not.toBeNull();
    expect(scrollContainer?.className).toContain("overflow-y-auto");
  });
});
