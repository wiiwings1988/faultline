// Original weather calls. Rebuild with tools/audio/weather-advisor.py
import clear from '../../../../assets/weather-advisor/01/zh/terran/clear.mp3'
import drizzle from '../../../../assets/weather-advisor/01/zh/terran/drizzle.mp3'
import rain from '../../../../assets/weather-advisor/01/zh/terran/rain.mp3'
import snow from '../../../../assets/weather-advisor/01/zh/terran/snow.mp3'
import sand from '../../../../assets/weather-advisor/01/zh/terran/sand.mp3'
import wind from '../../../../assets/weather-advisor/01/zh/terran/wind.mp3'
import thaw from '../../../../assets/weather-advisor/01/zh/terran/thaw.mp3'
import shift from '../../../../assets/weather-advisor/01/zh/terran/shift.mp3'
import sleet from '../../../../assets/weather-advisor/01/zh/terran/sleet.mp3'

export default {
  weather_clear: [clear],
  weather_drizzle: [drizzle],
  weather_rain: [rain],
  weather_snow: [snow],
  weather_sand: [sand],
  weather_wind: [wind],
  weather_thaw: [thaw],
  weather_shift: [shift],
  weather_sleet: [sleet],
} as const
