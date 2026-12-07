// Свой title и canonical (иначе наследовался canonical '/' корня, а он редиректит на /app).
export const metadata = { title: 'Контакты', alternates: { canonical: '/contacts' } };
export default function Layout({ children }) { return children; }
