import React, { useState, useEffect } from 'react';
import { 
  CloudSun, Droplets, Wind, Thermometer, CloudRain, AlertTriangle, 
  ShieldCheck, Calendar, MapPin, Search, RefreshCw, AlertCircle, Sparkles 
} from 'lucide-react';
import { api } from '../services/api';
import { WeatherData } from '../types';
import { useLanguage } from '../context/LanguageContext';
import { WeatherCard } from '../components/WeatherCard';

export const WeatherPage: React.FC = () => {
  const { t, language } = useLanguage();
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [searchCity, setSearchCity] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLocating, setIsLocating] = useState(false);

  const fetchWeatherData = async (options?: { location?: string; lat?: number; lon?: number }) => {
    setIsRefreshing(true);
    setErrorMessage(null);
    try {
      const data = await api.getWeather(options);
      setWeather(data);
    } catch (e: any) {
      console.error('Failed to load weather:', e);
      setErrorMessage(
        language === 'hi'
          ? 'मौसम डेटा लोड करने में असमर्थ। कृपया पुनः प्रयास करें।'
          : 'Unable to load real-time weather data. Please try again.'
      );
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
      setIsLocating(false);
    }
  };

  useEffect(() => {
    // Attempt automatic browser geolocation on initial mount
    if ('geolocation' in navigator) {
      setIsLocating(true);
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          fetchWeatherData({
            lat: pos.coords.latitude,
            lon: pos.coords.longitude
          });
        },
        () => {
          // Geolocation denied or unavailable: load default regional weather
          fetchWeatherData({ location: 'Madhya Pradesh, India' });
        },
        { timeout: 7000 }
      );
    } else {
      fetchWeatherData({ location: 'Madhya Pradesh, India' });
    }
  }, []);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchCity.trim()) return;
    fetchWeatherData({ location: searchCity.trim() });
  };

  const handleUseCurrentLocation = () => {
    if ('geolocation' in navigator) {
      setIsLocating(true);
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setSearchCity('');
          fetchWeatherData({
            lat: pos.coords.latitude,
            lon: pos.coords.longitude
          });
        },
        (err) => {
          setIsLocating(false);
          setErrorMessage(
            language === 'hi'
              ? 'स्थान की अनुमति अस्वीकृत। कृपया शहर का नाम टाइप करें।'
              : 'Location permission denied. Please enter a city name manually.'
          );
        },
        { timeout: 8000 }
      );
    }
  };

  if (isLoading && !weather) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-24 text-center">
        <div className="w-10 h-10 border-4 border-forest-600 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
        <p className="text-sm font-semibold text-forest-800">
          {language === 'hi'
            ? 'मौसम एवं रोग जोखिम विश्लेषण लोड हो रहा है...'
            : 'Connecting to Live Weather & Agromet Pathogen Correlation...'}
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 pb-24 space-y-6">
      
      {/* Header & Location Search Controls */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="text-xs font-bold uppercase tracking-wider text-forest-600 block">
              {language === 'hi' ? 'मौसम एवं रोग जोखिम विश्लेषण' : 'Agromet Climate & Pathogen Correlation'}
            </span>
            {weather?.is_live && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded-full">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Live OpenWeather
              </span>
            )}
          </div>
          <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-forest-900">
            {t('weather')}
          </h1>
          <p className="text-xs sm:text-sm text-gray-600 mt-0.5 max-w-xl">
            {language === 'hi'
              ? 'ओपनवेदर (OpenWeather) वास्तविक मौसम डेटा व फंगल-कीट प्रकोप से बचाव के वैज्ञानिक सुझाव'
              : 'Real-time agricultural weather context from OpenWeather indices to anticipate fungal and pest outbreaks'}
          </p>
        </div>

        {/* Location Search Bar & Geolocation Button */}
        <div className="flex items-center gap-2 w-full md:w-auto">
          <form onSubmit={handleSearchSubmit} className="relative flex-1 md:w-64">
            <input
              type="text"
              value={searchCity}
              onChange={(e) => setSearchCity(e.target.value)}
              placeholder={language === 'hi' ? 'शहर या जिला खोजें...' : 'Search city or district...'}
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-forest-200 bg-white/90 focus:outline-none focus:ring-2 focus:ring-forest-500 shadow-xs"
            />
            <Search className="w-4 h-4 text-gray-400 absolute left-2.5 top-2.5" />
          </form>

          <button
            type="button"
            onClick={handleUseCurrentLocation}
            disabled={isLocating}
            title={language === 'hi' ? 'वर्तमान स्थान का उपयोग करें' : 'Use Current Location'}
            className="p-2 rounded-xl bg-forest-50 text-forest-800 border border-forest-200 hover:bg-forest-100 transition-colors shrink-0 disabled:opacity-50"
          >
            <MapPin className={`w-4 h-4 ${isLocating ? 'animate-bounce text-forest-600' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => fetchWeatherData(weather?.location ? { location: weather.location } : undefined)}
            disabled={isRefreshing}
            title={language === 'hi' ? 'ताज़ा करें' : 'Refresh'}
            className="p-2 rounded-xl bg-forest-50 text-forest-800 border border-forest-200 hover:bg-forest-100 transition-colors shrink-0 disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-forest-600' : ''}`} />
          </button>
        </div>
      </div>

      {/* Error / Notification Banner if applicable */}
      {errorMessage && (
        <div className="bg-rose-50 border border-rose-200 p-3 rounded-xl flex items-center justify-between text-xs text-rose-800">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{errorMessage}</span>
          </div>
          <button
            onClick={() => fetchWeatherData({ location: 'Madhya Pradesh, India' })}
            className="font-bold underline ml-3 shrink-0"
          >
            {language === 'hi' ? 'रीसेट करें' : 'Reset'}
          </button>
        </div>
      )}

      {/* API Configuration Note if Key is Missing */}
      {!weather?.is_live && weather?.api_status && (
        <div className="bg-amber-50/80 border border-amber-200 p-2.5 rounded-xl flex items-center gap-2 text-xs text-amber-900">
          <Sparkles className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            {language === 'hi'
              ? '💡 रीयल-टाइम लाइव मौसम के लिए backend/.env में OPENWEATHER_API_KEY जोड़ें।'
              : '💡 To connect live real-time weather, add OPENWEATHER_API_KEY to your backend/.env file.'}
          </span>
        </div>
      )}

      {/* Main Weather Overview */}
      {weather && <WeatherCard weather={weather} compact={false} />}

      {/* Agromet Impact Analysis Grid */}
      {weather && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          
          <div className="glass-panel p-5 rounded-2xl border border-forest-100 shadow-card-soft">
            <div className="w-10 h-10 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center mb-3 font-bold text-base">
              💧
            </div>
            <h4 className="font-display font-bold text-base text-forest-900 mb-1">
              {language === 'hi' ? 'नमी एवं बीजाणु अंकुरण' : 'Humidity & Spore Germination'}
            </h4>
            <p className="text-xs text-gray-600 leading-relaxed">
              {language === 'hi'
                ? `${weather.humidity}% सापेक्ष आर्द्रता पर अल्टरनेरिया और फाइटोफ्थोरा जैसे फंगल बीजाणुओं को पत्तियों में प्रवेश करने के लिए मात्र 4 से 6 घंटे की नमी पर्याप्त होती है।`
                : `At ${weather.humidity}% relative humidity, fungal spores like Alternaria and Phytophthora require merely 4 to 6 hours of surface leaf moisture to penetrate leaf stomata.`}
            </p>
          </div>

          <div className="glass-panel p-5 rounded-2xl border border-forest-100 shadow-card-soft">
            <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center mb-3 font-bold text-base">
              🌡
            </div>
            <h4 className="font-display font-bold text-base text-forest-900 mb-1">
              {language === 'hi' ? 'तापमान का अनुकूल चक्र' : 'Temperature Windows'}
            </h4>
            <p className="text-xs text-gray-600 leading-relaxed">
              {language === 'hi'
                ? `वर्तमान ${weather.temperature}°C औसत तापमान झुलसा रोग के विस्तार के लिए अनुकूल है। ठंडी रातें और सुबह की ओस द्वितीयक संक्रमण चक्र बनाती हैं।`
                : `Current ${weather.temperature}°C average is optimal for vegetable blight expansion. Cooler nights coupled with morning dew create secondary infection windows.`}
            </p>
          </div>

          <div className="glass-panel p-5 rounded-2xl border border-forest-100 shadow-card-soft">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center mb-3 font-bold text-base">
              🛡
            </div>
            <h4 className="font-display font-bold text-base text-forest-900 mb-1">
              {language === 'hi' ? 'किसान भाइयों हेतु कार्य योजना' : 'Farmer Action Checklist'}
            </h4>
            <p className="text-xs text-gray-600 leading-relaxed">
              {language === 'hi' ? (
                <>
                  1. खेत में जल निकासी की नालियां साफ रखें।<br />
                  2. फव्वारा सिंचाई व जलभराव रोकें।<br />
                  3. मौसम साफ होने पर ट्राइकोडर्मा या फफूंदनाशक का छिड़काव करें।
                </>
              ) : (
                <>
                  1. Open field drain furrows.<br />
                  2. Suspend overhead sprinkler watering.<br />
                  3. Apply bio-protective Trichoderma if rain breaks for 3+ hours.
                </>
              )}
            </p>
          </div>

        </div>
      )}

    </div>
  );
};
