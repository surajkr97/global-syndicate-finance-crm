import './globals.css';
import brand from '../lib/brand.cjs';
import { AuthProvider } from '../contexts/AuthContext';
import { ThemeProvider } from '../contexts/ThemeContext';
import { LocaleProvider } from '../contexts/LocaleContext';
import { NotificationProvider } from '../contexts/NotificationContext';
import { ChatProvider } from '../contexts/ChatContext';
import { CallProvider } from '../contexts/CallContext';
import { SoftphoneProvider } from '../contexts/SoftphoneContext';
import CallOverlay from '../components/chat/CallOverlay';
import LiveCallBanner from '../components/telephony/LiveCallBanner';
import Layout from '../components/Layout';
import RouteGuard from '../components/RouteGuard';
import ErrorBoundary from '../components/ErrorBoundary';

export const metadata = {
    title: brand.productName,
    description: `${brand.productName}: leads, quotes, GST invoices, and payments for loans, investments, and insurance.`,
};

export default function RootLayout({ children }) {
    return (
        <html lang="en">
            <head>
                <link rel="preconnect" href="https://fonts.googleapis.com" />
                <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
            </head>
            <body className="antialiased">
                <ThemeProvider>
                    <LocaleProvider>
                        <AuthProvider>
                            <NotificationProvider>
                                <ChatProvider>
                                    <CallProvider>
                                        <SoftphoneProvider>
                                            <ErrorBoundary>
                                                <RouteGuard>
                                                    <Layout>
                                                        {children}
                                                    </Layout>
                                                </RouteGuard>
                                            </ErrorBoundary>
                                            <CallOverlay />
                                            <LiveCallBanner />
                                        </SoftphoneProvider>
                                    </CallProvider>
                                </ChatProvider>
                            </NotificationProvider>
                        </AuthProvider>
                    </LocaleProvider>
                </ThemeProvider>
            </body>
        </html>
    );
}
