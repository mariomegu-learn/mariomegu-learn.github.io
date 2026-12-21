tailwind.config = {
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        primary: "#0078D4",
        "background-light": "#F3F2F1",
        "background-dark": "#1E1E1E",
        "surface-light": "#FFFFFF",
        "surface-dark": "#2D2D2D",
        "text-light": "#323130",
        "text-dark": "#F3F2F1",
        "danger-light": "#FDE7E9",
        "danger-dark": "#442726",
        "danger-text-light": "#A80000",
        "danger-text-dark": "#F1707B",
        "success-light": "#DFF6DD",
        "success-dark": "#233D24",
        "success-text-light": "#107C10",
        "success-text-dark": "#6BCB77",
        "info-light": "#E7F3FF",
        "info-dark": "#1E3A5F",
        "info-text-light": "#005A9E",
        "info-text-dark": "#4A9EFF",
      },
      fontFamily: {
        display: ['"Segoe UI"', '"Segoe UI Web (West European)"', "-apple-system", "BlinkMacSystemFont", "Roboto", '"Helvetica Neue"', "sans-serif"],
      },
      borderRadius: {
        DEFAULT: "8px",
      },
    },
  },
};