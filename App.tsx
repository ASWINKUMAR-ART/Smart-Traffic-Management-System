
import React, { useState, useEffect } from 'react';
import Dashboard from './components/Dashboard';
import CitizenPortal from './components/CitizenPortal';

const App: React.FC = () => {
    // Default to dashboard if hash is empty or invalid
    const getRouteFromHash = () => window.location.hash || '#dashboard';
    const [route, setRoute] = useState(getRouteFromHash());

    useEffect(() => {
        const handleHashChange = () => {
            setRoute(getRouteFromHash());
        };

        window.addEventListener('hashchange', handleHashChange, false);
        return () => {
            window.removeEventListener('hashchange', handleHashChange, false);
        };
    }, []);

    return (
        <div className="min-h-screen bg-gray-900">
            <div className={route === '#dashboard' ? '' : 'hidden'}>
                <Dashboard />
            </div>
            <div className={route === '#citizen' ? '' : 'hidden'}>
                <CitizenPortal />
            </div>
        </div>
    );
};

export default App;
