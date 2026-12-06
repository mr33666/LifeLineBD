import { useCallback, useEffect, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Compass,
  Crosshair,
  Link2,
  MapPin,
  Navigation,
  PhoneCall,
  Route as RouteIcon,
  ShieldAlert,
  WifiOff,
} from 'lucide-react';
import { formatBst, TEXT } from '../i18n/translations';
import { BD_LOCATION_PRESETS } from './RolePortalPanel';
import type { DirectoriesPayload, GeoPoint, Hospital, Language } from '../types/lifeline';

type ComputeRoutesPromise = ReturnType<typeof google.maps.routes.Route.computeRoutes>;

interface RouteRendererProps {
  origin: google.maps.LatLngLiteral | null;
  destination: google.maps.LatLngLiteral | null;
  onRouteSummary: (summary: { distanceText: string; etaText: string } | null) => void;
}

function RouteRenderer({ origin, destination, onRouteSummary }: RouteRendererProps) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{ key: string; promise: ComputeRoutesPromise } | null>(null);
  const summaryCbRef = useRef(onRouteSummary);
  summaryCbRef.current = onRouteSummary;

  const originLat = origin?.lat ?? null;
  const originLng = origin?.lng ?? null;
  const destLat = destination?.lat ?? null;
  const destLng = destination?.lng ?? null;

  useEffect(() => {
    if (!routesLib || !map || originLat === null || originLng === null || destLat === null || destLng === null) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      summaryCbRef.current(null);
      return;
    }

    const requestKey = `${originLat.toFixed(5)},${originLng.toFixed(5)}->${destLat.toFixed(5)},${destLng.toFixed(5)}:DRIVING`;
    if (lastFetchedKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      return;
    }

    let cancelled = false;
    let activePromise: ComputeRoutesPromise;

    if (inFlightRef.current?.key === requestKey) {
      activePromise = inFlightRef.current.promise;
    } else {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;

      activePromise = routesLib.Route.computeRoutes({
        origin: { lat: originLat, lng: originLng },
        destination: { lat: destLat, lng: destLng },
        travelMode: 'DRIVING',
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
      });
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    activePromise
      .then(({ routes }) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) inFlightRef.current = null;
        lastFetchedKeyRef.current = requestKey;
        if (!routes || routes.length === 0) {
          summaryCbRef.current(null);
          return;
        }
        const route = routes[0];
        const newPolylines = route.createPolylines();
        newPolylines.forEach((polyline: google.maps.Polyline) => {
          polyline.setOptions({
            strokeColor: '#DC2626',
            strokeOpacity: 0.92,
            strokeWeight: 5,
          });
          polyline.setMap(map);
        });
        polylinesRef.current = newPolylines;
        if (route.viewport) {
          map.fitBounds(route.viewport);
        }

        const meters = route.distanceMeters ?? 0;
        const ms = route.durationMillis ?? 0;
        summaryCbRef.current({
          distanceText: meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${meters} m`,
          etaText: `${Math.max(1, Math.round(ms / 60000))} min`,
        });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) inFlightRef.current = null;
        lastFetchedKeyRef.current = requestKey;
        const msg = String(error);
        if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('OVER_QUERY_LIMIT') || msg.includes('429')) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        summaryCbRef.current(null);
      });

    return () => {
      cancelled = true;
    };
  }, [routesLib, map, originLat, originLng, destLat, destLng]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
}

interface SelectedPin {
  id: string;
  title: string;
  subtitle: string;
  meta: string;
  lat: number;
  lng: number;
  phone?: string;
  hospital?: Hospital;
}

interface LiveMapPanelProps {
  lang: Language;
  location: GeoPoint;
  isOffline: boolean;
  isLiveSharing: boolean;
  shareToken: string | null;
  directories: DirectoriesPayload | null;
  onRequestGps: () => void;
  onManualLocation: (lat: number, lng: number, label?: string) => void;
  onStopSharing: () => void;
  onCreateShareLink: () => void;
  onQuickSos: () => void;
  onInspectHospital: (hospital: Hospital) => void;
}

export function LiveMapPanel({
  lang,
  location,
  isOffline,
  isLiveSharing,
  shareToken,
  directories,
  onRequestGps,
  onManualLocation,
  onStopSharing,
  onCreateShareLink,
  onQuickSos,
  onInspectHospital,
}: LiveMapPanelProps) {
  const t = TEXT[lang];
  const mapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
  const [manualMode, setManualMode] = useState(false);
  const [layerHospitals, setLayerHospitals] = useState(true);
  const [layerAmbulances, setLayerAmbulances] = useState(true);
  const [layerBlood, setLayerBlood] = useState(true);
  const [layerDisasters, setLayerDisasters] = useState(true);
  const [selectedPin, setSelectedPin] = useState<SelectedPin | null>(null);
  const [routeDest, setRouteDest] = useState<google.maps.LatLngLiteral | null>(null);
  const [routeSummary, setRouteSummary] = useState<{ distanceText: string; etaText: string } | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 10000);
    return () => window.clearInterval(id);
  }, []);

  const locationAgeSec = Math.max(0, Math.round((nowTick - location.updatedAt) / 1000));
  const isStale = location.source === 'GPS' && locationAgeSec > 30;

  const handleMapClick = useCallback(
    (ev: { detail: { latLng?: { lat: number; lng: number } | null } }) => {
      if (!manualMode || !ev.detail.latLng) return;
      onManualLocation(ev.detail.latLng.lat, ev.detail.latLng.lng);
      setManualMode(false);
    },
    [manualMode, onManualLocation]
  );

  const smsHref = `sms:999?body=${encodeURIComponent(
    `LIFELINE BD SOS: Need urgent help at ${location.lat.toFixed(5)},${location.lng.toFixed(5)} (${location.address})`
  )}`;

  return (
    <div className="space-y-4">
      {isOffline && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200">
          <div className="flex items-center gap-2.5">
            <WifiOff className="h-4 w-4 shrink-0" />
            <span>{t.offlineWarning}</span>
          </div>
          <div className="flex items-center gap-2">
            <a
              href="tel:999"
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 whitespace-nowrap"
            >
              <PhoneCall className="h-3.5 w-3.5" />
              {t.call999}
            </a>
            <a
              href={smsHref}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 whitespace-nowrap dark:border-red-800 dark:bg-slate-900 dark:text-red-300"
            >
              Send SMS Pin
            </a>
          </div>
        </div>
      )}

      {/* Explicit Consent & Telemetry Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {location.consentGranted ? 'Live GPS Active' : 'Manual / Default Location'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">
                {location.lat.toFixed(5)}, {location.lng.toFixed(5)}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">±{Math.round(location.accuracyM)}m</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{formatBst(location.updatedAt)}</span>
            </div>
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">{location.address}</p>
            {!location.consentGranted && (
              <p className="text-xs text-slate-500 dark:text-slate-400">{t.gpsConsentNotice}</p>
            )}
            {isStale && (
              <p className="text-xs font-medium text-amber-700 dark:text-amber-400">
                {t.staleWarning} ({locationAgeSec}s ago)
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onRequestGps}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
            >
              <Crosshair className="h-3.5 w-3.5" />
              {t.enableGps}
            </button>

            <button
              type="button"
              onClick={() => setManualMode((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
                manualMode
                  ? 'border-red-600 bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
              }`}
            >
              <MapPin className="h-3.5 w-3.5" />
              {manualMode ? 'Click Map to Set Pin' : 'Select Pin Manually'}
            </button>

            {isLiveSharing ? (
              <button
                type="button"
                onClick={onStopSharing}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 whitespace-nowrap dark:border-red-800 dark:bg-red-950/40 dark:text-red-300"
              >
                {t.stopSharing}
              </button>
            ) : (
              <button
                type="button"
                onClick={onCreateShareLink}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <Link2 className="h-3.5 w-3.5" />
                {t.shareLink}
              </button>
            )}

            <button
              type="button"
              onClick={onQuickSos}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700 whitespace-nowrap"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              {t.triggerSos}
            </button>
          </div>
        </div>

        {shareToken && isLiveSharing && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
            <span className="text-slate-600 dark:text-slate-300">
              Temporary SOS Tracking Token (60 min expiry):{' '}
              <strong className="font-mono-tabular text-slate-900 dark:text-white">{shareToken}</strong>
            </span>
            <span className="text-slate-500">Shared with authorized responders & verified contacts only</span>
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
          <span className="text-[11px] font-bold text-slate-500">Bangladesh Area Hubs:</span>
          <select
            aria-label="Select realistic Bangladesh neighborhood"
            value=""
            onChange={(e) => {
              const preset = BD_LOCATION_PRESETS.find((p) => p.id === e.target.value);
              if (preset) onManualLocation(preset.lat, preset.lng, preset.address);
            }}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="">Jump to Bangladesh District / Neighborhood...</option>
            {BD_LOCATION_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Layer Controls & Route Readout */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/80">
          <button
            type="button"
            onClick={() => setLayerHospitals((v) => !v)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              layerHospitals
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
            }`}
          >
            Hospitals ({directories?.hospitals.length ?? 0})
          </button>
          <button
            type="button"
            onClick={() => setLayerAmbulances((v) => !v)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              layerAmbulances
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
            }`}
          >
            Ambulances ({directories?.ambulances.length ?? 0})
          </button>
          <button
            type="button"
            onClick={() => setLayerBlood((v) => !v)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              layerBlood
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
            }`}
          >
            Blood & Donors ({(directories?.bloodBanks.length ?? 0) + (directories?.bloodDonors.length ?? 0)})
          </button>
          <button
            type="button"
            onClick={() => setLayerDisasters((v) => !v)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              layerDisasters
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
            }`}
          >
            Disasters & Shelters ({(directories?.disasters.length ?? 0) + (directories?.shelters.length ?? 0)})
          </button>
        </div>

        {routeSummary && (
          <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-900">
            <RouteIcon className="h-3.5 w-3.5 text-red-600" />
            <span className="font-semibold tabular-nums text-slate-900 dark:text-white">
              {routeSummary.distanceText} · ETA {routeSummary.etaText}
            </span>
            <button
              type="button"
              onClick={() => setRouteDest(null)}
              className="text-slate-500 hover:text-slate-900 dark:hover:text-white"
            >
              Clear
            </button>
          </div>
        )}
      </div>

      {/* Interactive Google Map Canvas */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-900">
        {mapsApiKey ? (
          <div className="h-[460px] w-full">
            <APIProvider apiKey={mapsApiKey} language={lang} region="BD">
              <GoogleMap
                defaultCenter={{ lat: location.lat, lng: location.lng }}
                center={{ lat: location.lat, lng: location.lng }}
                defaultZoom={12}
                mapId="DEMO_MAP_ID"
                gestureHandling="greedy"
                onClick={handleMapClick}
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                style={{ width: '100%', height: '100%' }}
              >
                {/* User Position Marker */}
                <AdvancedMarker
                  position={{ lat: location.lat, lng: location.lng }}
                  onClick={() =>
                    setSelectedPin({
                      id: 'user-pin',
                      title: 'Your Location',
                      subtitle: location.address,
                      meta: `${location.source} · ±${Math.round(location.accuracyM)}m`,
                      lat: location.lat,
                      lng: location.lng,
                    })
                  }
                >
                  <Pin background="#0F172A" glyphColor="#FFFFFF" borderColor="#FFFFFF" />
                </AdvancedMarker>

                {/* Verified Hospitals */}
                {layerHospitals &&
                  directories?.hospitals.map((h) => (
                    <AdvancedMarker
                      key={`h-${h.id}`}
                      position={{ lat: h.lat, lng: h.lng }}
                      onClick={() =>
                        setSelectedPin({
                          id: `h-${h.id}`,
                          title: lang === 'bn' ? h.nameBn : h.name,
                          subtitle: `${h.upazilaThana}, ${h.district} · ${h.address}`,
                          meta: `ICU ${h.icuBedsAvailable} · CCU ${h.ccuBedsAvailable} · NICU ${h.nicuBedsAvailable} · Gen ${h.generalBedsAvailable} · ${h.distanceKm} km`,
                          lat: h.lat,
                          lng: h.lng,
                          phone: h.erPhone,
                          hospital: h,
                        })
                      }
                    >
                      <Pin background="#DC2626" glyphColor="#FFFFFF" borderColor="#991B1B" />
                    </AdvancedMarker>
                  ))}

                {/* Verified Ambulances */}
                {layerAmbulances &&
                  directories?.ambulances.map((a) => (
                    <AdvancedMarker
                      key={`a-${a.id}`}
                      position={{ lat: a.lat, lng: a.lng }}
                      onClick={() =>
                        setSelectedPin({
                          id: `a-${a.id}`,
                          title: `${a.vehicleType.replace('_', ' ')} · ${a.vehiclePlate}`,
                          subtitle: `${a.driverName} · ${a.hospitalName}`,
                          meta: `ETA ${a.etaMinutes} min · ${a.distanceKm} km · ৳${a.baseFareBdt}`,
                          lat: a.lat,
                          lng: a.lng,
                          phone: a.driverPhone,
                        })
                      }
                    >
                      <Pin background="#0284C7" glyphColor="#FFFFFF" borderColor="#0369A1" />
                    </AdvancedMarker>
                  ))}

                {/* Blood Banks */}
                {layerBlood &&
                  directories?.bloodBanks.map((b) => (
                    <AdvancedMarker
                      key={`b-${b.id}`}
                      position={{ lat: b.lat, lng: b.lng }}
                      onClick={() =>
                        setSelectedPin({
                          id: `b-${b.id}`,
                          title: b.name,
                          subtitle: b.address,
                          meta: `Verified Blood Bank · ${b.distanceKm} km`,
                          lat: b.lat,
                          lng: b.lng,
                          phone: b.phone,
                        })
                      }
                    >
                      <Pin background="#BE123C" glyphColor="#FFFFFF" borderColor="#881337" />
                    </AdvancedMarker>
                  ))}

                {/* Disasters & Shelters */}
                {layerDisasters &&
                  directories?.shelters.map((s) => (
                    <AdvancedMarker
                      key={`s-${s.id}`}
                      position={{ lat: s.lat, lng: s.lng }}
                      onClick={() =>
                        setSelectedPin({
                          id: `s-${s.id}`,
                          title: s.name,
                          subtitle: s.facilities,
                          meta: `Occupancy ${s.occupancy}/${s.capacity} · ${s.distanceKm} km`,
                          lat: s.lat,
                          lng: s.lng,
                        })
                      }
                    >
                      <Pin background="#059669" glyphColor="#FFFFFF" borderColor="#065F46" />
                    </AdvancedMarker>
                  ))}

                {selectedPin && (
                  <InfoWindow
                    position={{ lat: selectedPin.lat, lng: selectedPin.lng }}
                    onCloseClick={() => setSelectedPin(null)}
                  >
                    <div className="max-w-xs space-y-1.5 p-1 text-slate-900">
                      <p className="text-sm font-semibold">{selectedPin.title}</p>
                      <p className="text-xs text-slate-600">{selectedPin.subtitle}</p>
                      <p className="text-xs font-medium text-slate-800 tabular-nums">{selectedPin.meta}</p>
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        {selectedPin.hospital && (
                          <button
                            type="button"
                            onClick={() => onInspectHospital(selectedPin.hospital!)}
                            className="rounded bg-red-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-700"
                          >
                            Full Details
                          </button>
                        )}
                        {selectedPin.id !== 'user-pin' && (
                          <button
                            type="button"
                            onClick={() => setRouteDest({ lat: selectedPin.lat, lng: selectedPin.lng })}
                            className="inline-flex items-center gap-1 rounded bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800"
                          >
                            <Navigation className="h-3 w-3" />
                            Route & ETA
                          </button>
                        )}
                        {selectedPin.phone && (
                          <a
                            href={`tel:${selectedPin.phone}`}
                            className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-100"
                          >
                            <PhoneCall className="h-3 w-3" />
                            Call
                          </a>
                        )}
                      </div>
                    </div>
                  </InfoWindow>
                )}

                <RouteRenderer
                  origin={{ lat: location.lat, lng: location.lng }}
                  destination={routeDest}
                  onRouteSummary={setRouteSummary}
                />
              </GoogleMap>
            </APIProvider>
          </div>
        ) : (
          <div className="flex h-[320px] flex-col items-center justify-center gap-2 p-6 text-center text-sm text-slate-600 dark:text-slate-300">
            <Compass className="h-8 w-8 text-slate-400" />
            <p className="font-medium">Interactive Google Map requires VITE_GOOGLE_MAPS_API_KEY.</p>
            <p className="text-xs text-slate-500">All distance-sorted directories and SOS tracking remain active.</p>
          </div>
        )}
      </div>

      {/* Nearest Verified Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">Nearest Verified Hospital</p>
          <p className="mt-1 truncate text-sm font-semibold text-slate-900 dark:text-white">
            {directories?.hospitals[0]?.name || 'Loading...'}
          </p>
          <p className="mt-1 text-xs text-slate-600 tabular-nums dark:text-slate-300">
            {directories?.hospitals[0]
              ? `${directories.hospitals[0].distanceKm} km · ${directories.hospitals[0].icuBedsAvailable} ICU beds`
              : '—'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">Nearest Verified Ambulance</p>
          <p className="mt-1 truncate text-sm font-semibold text-slate-900 dark:text-white">
            {directories?.ambulances[0]?.vehiclePlate || 'Loading...'}
          </p>
          <p className="mt-1 text-xs text-slate-600 tabular-nums dark:text-slate-300">
            {directories?.ambulances[0]
              ? `ETA ${directories.ambulances[0].etaMinutes} min · ${directories.ambulances[0].distanceKm} km`
              : '—'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">Nearest Blood Bank</p>
          <p className="mt-1 truncate text-sm font-semibold text-slate-900 dark:text-white">
            {directories?.bloodBanks[0]?.name || 'Loading...'}
          </p>
          <p className="mt-1 text-xs text-slate-600 tabular-nums dark:text-slate-300">
            {directories?.bloodBanks[0] ? `${directories.bloodBanks[0].distanceKm} km · 8 groups stocked` : '—'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">Active Disaster Advisories</p>
          <p className="mt-1 truncate text-sm font-semibold text-slate-900 dark:text-white">
            {directories?.disasters[0]?.title || 'All Clear'}
          </p>
          <p className="mt-1 text-xs text-slate-600 tabular-nums dark:text-slate-300">
            {directories?.disasters.length ?? 0} verified alerts nationwide
          </p>
        </div>
      </div>
    </div>
  );
}
