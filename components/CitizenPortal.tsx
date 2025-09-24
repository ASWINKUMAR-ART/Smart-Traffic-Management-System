
import React, { useState, useEffect } from 'react';
import { IncidentType, NewIncidentReport, IncidentReport, RouteSuggestion, incidentTypeLabels } from '../types';
import { postIncident } from '../services/api';
import { postMockIncident } from '../services/mockApi';
import { useGeolocation } from '../hooks/useGeolocation';
import { MapPinIcon, RouteIcon, AlertTriangleIcon, ArrowLeftIcon } from './Icons';

// Sub-components defined outside the main component

const Spinner: React.FC = () => (
    <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white"></div>
);

interface ReportFormProps {
    onSubmitSuccess: (result: IncidentReport) => void;
}

const ReportForm: React.FC<ReportFormProps> = ({ onSubmitSuccess }) => {
    const [type, setType] = useState<IncidentType>(IncidentType.JAM);
    const [location, setLocation] = useState('');
    const [description, setDescription] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const { data: geoData, loading: geoLoading, error: geoError, getLocation } = useGeolocation();
    
    useEffect(() => {
        if (geoData) {
            setLocation(`Lat: ${geoData.latitude.toFixed(5)}, Lon: ${geoData.longitude.toFixed(5)}`);
        }
    }, [geoData]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!location || !description) {
            setError('Location and description are required.');
            return;
        }
        setIsSubmitting(true);
        setError(null);
        
        const newReport: NewIncidentReport = { type, location, description };
        try {
            const result = await postIncident(newReport);
            onSubmitSuccess(result);
        } catch (err) {
            // If the real API fails, fall back to the mock API for a seamless demo experience.
            console.warn("Could not connect to the real API. Submitting to mock service instead.", err);
            try {
                const mockResult = await postMockIncident(newReport);
                onSubmitSuccess(mockResult);
            } catch (mockErr) {
                 setError(err instanceof Error ? err.message : 'An unknown error occurred.');
            }
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <form onSubmit={handleSubmit} className="space-y-6">
            <div>
                <label htmlFor="type" className="block text-sm font-medium text-gray-300">Type of Incident</label>
                <select id="type" value={type} onChange={e => setType(e.target.value as IncidentType)} className="mt-1 block w-full bg-gray-700 border-gray-600 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-cyan-500 focus:border-cyan-500 sm:text-sm text-white">
                    {Object.entries(incidentTypeLabels).map(([key, label]) => (
                        <option key={key} value={key}>{label}</option>
                    ))}
                </select>
            </div>
            
            <div>
                <label htmlFor="location" className="block text-sm font-medium text-gray-300">Location</label>
                <div className="mt-1 flex rounded-md shadow-sm">
                    <input type="text" id="location" value={location} onChange={e => setLocation(e.target.value)} placeholder="e.g., Junction A (Main St)" className="flex-1 block w-full min-w-0 rounded-none rounded-l-md bg-gray-700 border-gray-600 px-3 py-2 focus:ring-cyan-500 focus:border-cyan-500 sm:text-sm text-white" />
                    <button type="button" onClick={getLocation} disabled={geoLoading} className="inline-flex items-center px-3 rounded-r-md border border-l-0 border-gray-600 bg-gray-600 text-gray-300 hover:bg-gray-500">
                        {geoLoading ? <Spinner /> : <MapPinIcon className="w-5 h-5"/>}
                    </button>
                </div>
                {geoError && <p className="mt-2 text-xs text-red-400">{geoError.message}</p>}
            </div>

            <div>
                <label htmlFor="description" className="block text-sm font-medium text-gray-300">Brief Description</label>
                <textarea id="description" rows={3} value={description} onChange={e => setDescription(e.target.value)} className="mt-1 block w-full bg-gray-700 border-gray-600 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-cyan-500 focus:border-cyan-500 sm:text-sm text-white" placeholder="e.g., Two-car collision, blocking northbound lane."></textarea>
            </div>
            
            {error && <p className="text-red-400 text-sm">{error}</p>}

            <div>
                <button type="submit" disabled={isSubmitting} className="w-full flex justify-center py-3 px-4 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-cyan-600 hover:bg-cyan-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-cyan-500 focus:ring-offset-gray-900 disabled:bg-gray-500">
                    {isSubmitting ? <Spinner /> : 'Submit Report'}
                </button>
            </div>
        </form>
    );
};

interface ConfirmationProps {
    result: IncidentReport;
    onReset: () => void;
}

const Confirmation: React.FC<ConfirmationProps> = ({ result, onReset }) => {
    const [selectedRouteIndex, setSelectedRouteIndex] = useState<number | null>(null);

    const handleSelectRoute = (route: RouteSuggestion, index: number) => {
        setSelectedRouteIndex(index);
        // "Update dashboard's route optimization logic" by dispatching an event
        window.dispatchEvent(new CustomEvent('routeSelected', { detail: route }));
    };
    
    return (
        <div className="text-center space-y-6 animate-fade-in flex flex-col items-center">
            <svg className="h-16 w-16 text-green-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <h2 className="text-2xl font-bold text-white">Report Submitted Successfully!</h2>
            <p className="text-gray-400 max-w-sm">Thank you for helping improve traffic flow. Your report for '{incidentTypeLabels[result.type]}' at {result.location} has been received.</p>
            
            {result.suggested_routes && result.suggested_routes.length > 0 && (
                <div className="w-full text-left bg-gray-800/70 p-4 rounded-lg border border-cyan-500/30">
                    <h3 className="font-bold text-cyan-400 flex items-center mb-3"><RouteIcon className="mr-2"/> Suggested Alternate Routes</h3>
                    <ul className="space-y-2">
                        {result.suggested_routes.map((route: RouteSuggestion, index: number) => {
                            const isSelected = selectedRouteIndex === index;
                            return (
                                <li 
                                    key={index} 
                                    className={`text-sm bg-gray-700/50 p-3 rounded-lg flex justify-between items-center transition-all duration-300 ${isSelected ? 'ring-2 ring-cyan-400 bg-cyan-900/50' : ''}`}
                                >
                                    <div>
                                        <p className="font-semibold">{route.description}</p>
                                        <p className="text-gray-300">Via: {route.path.join(' → ')}</p>
                                    </div>
                                    <button 
                                        onClick={() => handleSelectRoute(route, index)}
                                        className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${isSelected ? 'bg-cyan-500 text-white cursor-default' : 'bg-gray-600 hover:bg-cyan-600 text-white'}`}
                                        disabled={isSelected}
                                    >
                                        {isSelected ? 'Selected' : 'Select'}
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                </div>
            )}

            <button onClick={onReset} className="w-full flex justify-center py-3 px-4 border border-gray-600 rounded-md shadow-sm text-sm font-medium text-white bg-gray-700 hover:bg-gray-600 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-gray-500 focus:ring-offset-gray-900">
                Submit Another Report
            </button>
        </div>
    );
};


const CitizenPortal: React.FC = () => {
    const [submittedReport, setSubmittedReport] = useState<IncidentReport | null>(null);

    const handleSuccess = (result: IncidentReport) => {
        setSubmittedReport(result);
        // Dispatch a custom event to notify other parts of the app (like the Dashboard)
        window.dispatchEvent(new CustomEvent('incidentReported', { detail: result }));
    };

    const handleReset = () => {
        setSubmittedReport(null);
    };

    const navigateToDashboard = (e: React.MouseEvent<HTMLAnchorElement>) => {
        e.preventDefault();
        window.location.hash = 'dashboard';
    };

    return (
        <div className="min-h-screen flex items-center justify-center p-4 relative animate-gradient-bg">
             <a 
                href="#dashboard" 
                onClick={navigateToDashboard}
                className="absolute top-4 left-4 z-10 flex items-center text-sm text-gray-400 hover:text-cyan-400 transition-colors bg-gray-900/50 backdrop-blur-sm px-3 py-2 rounded-lg cursor-pointer"
            >
                <ArrowLeftIcon className="w-4 h-4 mr-2" />
                Back to Dashboard
            </a>
            <div className="w-full max-w-md mx-auto bg-gray-900/80 backdrop-blur-sm rounded-2xl shadow-2xl p-6 md:p-8 space-y-6 border border-gray-700">
                <header className="text-center">
                    <AlertTriangleIcon className="mx-auto h-10 w-10 text-cyan-400"/>
                    <h1 className="mt-2 text-2xl font-bold tracking-tight text-white">Citizen Traffic Report</h1>
                    <p className="mt-1 text-sm text-gray-400">Report incidents to help us manage traffic in real-time.</p>
                </header>
                {submittedReport ? (
                    <Confirmation result={submittedReport} onReset={handleReset} />
                ) : (
                    <ReportForm onSubmitSuccess={handleSuccess} />
                )}
            </div>
        </div>
    );
};

export default CitizenPortal;
