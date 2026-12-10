// Business Flow (company level): each page draws its own top bar and brand colours (_frame.tsx), so its views can sit
// in the sidebar.
export default function FlowLayout({ children }: { children: React.ReactNode }) {
  return children;
}
