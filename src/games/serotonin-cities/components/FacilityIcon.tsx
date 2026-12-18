import { useState } from 'react';
import {
  Award,
  BookOpen,
  Building2,
  Droplets,
  Factory,
  Flame,
  GraduationCap,
  Hammer,
  Hand,
  Home,
  Hospital,
  Landmark,
  MapPlus,
  Route,
  ShoppingBag,
  TrainFront,
  Trees,
  Trophy,
  Wind,
  Zap,
} from 'lucide-react';
import type { ToolId } from '../game/types';

const GENERATED_FACILITY_IMAGES: Partial<Record<ToolId, string>> = {
  2: '/src/assets/images/icon_residential_1797469987918.jpg',
  3: '/src/assets/images/icon_commercial_1797469988303.jpg',
  4: '/src/assets/images/icon_industrial_1797469988611.jpg',
  5: '/src/assets/images/icon_park_1797469988739.jpg',
  6: '/src/assets/images/icon_power_plant_1797469989321.jpg',
  7: '/src/assets/images/icon_water_tower_1797469990219.jpg',
  10: '/src/assets/images/icon_school_1797470769276.jpg',
  11: '/src/assets/images/icon_hospital_1797470769768.jpg',
  12: '/src/assets/images/icon_station_1797470771594.jpg',
  13: '/src/assets/images/icon_mall_1797470769845.jpg',
  14: '/src/assets/images/icon_stadium_1797470771347.jpg',
  15: '/src/assets/images/icon_plaza_1797470772715.jpg',
};

interface FacilityIconProps {
  toolId: ToolId;
  name: string;
  active?: boolean;
}

export function FacilityIcon({ toolId, name, active }: FacilityIconProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const src = GENERATED_FACILITY_IMAGES[toolId];

  if (src && !imgFailed) {
    return (
      <div
        className={`w-9 h-9 rounded-lg overflow-hidden shrink-0 border transition-transform duration-150 ${
          active
            ? 'border-white/50 shadow-sm scale-[1.03]'
            : 'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800'
        }`}
      >
        <img
          src={src}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
          draggable={false}
        />
      </div>
    );
  }

  const getTint = (): string => {
    if (active) return 'border-white/30 bg-white/15';
    switch (toolId) {
      case 16:
        return 'border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/50';
      case 17:
        return 'border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50';
      case 18:
        return 'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50';
      case 19:
        return 'border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/50';
      default:
        return 'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800';
    }
  };

  const getIconColor = (): string => {
    if (active) return 'text-white';
    switch (toolId) {
      case 16:
        return 'text-sky-600 dark:text-sky-400';
      case 17:
        return 'text-rose-600 dark:text-rose-400';
      case 18:
        return 'text-amber-700 dark:text-amber-400';
      case 19:
        return 'text-indigo-600 dark:text-indigo-400';
      default:
        return 'text-slate-700 dark:text-slate-200';
    }
  };

  const iconClass = `w-5 h-5 ${getIconColor()}`;

  const renderFallback = () => {
    switch (toolId) {
      case 'p':
        return <Hand className={iconClass} />;
      case 1:
        return <Route className={iconClass} />;
      case 2:
        return <Home className={iconClass} />;
      case 3:
        return <Building2 className={iconClass} />;
      case 4:
        return <Factory className={iconClass} />;
      case 5:
        return <Trees className={iconClass} />;
      case 6:
        return <Zap className={iconClass} />;
      case 16:
        return <Wind className={iconClass} />;
      case 7:
        return <Droplets className={iconClass} />;
      case 10:
        return <GraduationCap className={iconClass} />;
      case 11:
        return <Hospital className={iconClass} />;
      case 17:
        return <Flame className={iconClass} />;
      case 12:
        return <TrainFront className={iconClass} />;
      case 13:
        return <ShoppingBag className={iconClass} />;
      case 18:
        return <BookOpen className={iconClass} />;
      case 14:
        return <Trophy className={iconClass} />;
      case 15:
        return <Landmark className={iconClass} />;
      case 19:
        return <Award className={iconClass} />;
      case 'b':
        return <Hammer className={iconClass} />;
      case 'x':
        return <MapPlus className={iconClass} />;
    }
  };

  return (
    <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border ${getTint()}`}>
      {renderFallback()}
    </div>
  );
}
