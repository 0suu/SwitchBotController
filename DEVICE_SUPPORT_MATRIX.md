# Device Support Matrix / 対応デバイス一覧

[SwitchBot Open API v1.1](https://github.com/OpenWonderLabs/SwitchBotAPI) の製品別資料と [アプリの機種定義](src/renderer/src/deviceDefinitions.ts) の対応を示します。

- 「アプリ」の「状態」は状態取得対象、「操作」は操作パネルありを表します。API が提供する全操作の実機動作を保証するものではありません。
- Commands と Status fields は公式仕様の項目です。共通の deviceId、deviceType、hubDeviceId を省略しています。製品名と API の型名は異なる場合があります。
- 赤外線リモコンは remoteType 別に操作を選びます。未知の型も一覧に表示し、機種を推測しての自動照会は行いません。
- [デイリーステーション](https://support.switch-bot.com/hc/ja/articles/46063757062935)は今日の一言とカスタムページを変更できます。ページの消去は確認後に空文字を送ります。
- 電池残量が4段階で返る機種では範囲を表示します。Relay Switch 1 は電力計測非対応のため、API が返す固定のゼロを表示しません。

## Hubs, locks, blinds, and curtains

| Product | API deviceType | Commands | Status fields | アプリ |
|---|---|---|---|---|
| AI Hub | AI Hub | — | version, onlineStatus | 状態 |
| Hub 2 | Hub 2 | — | temperature, lightLevel, version, humidity | 状態 |
| Hub 3 | Hub 3 | — | version, temperature, lightLevel, humidity, moveDetected, onlineStatus | 状態 |
| Hub 4 | Hub 4 | — | version, temperature, lightLevel, humidity, moveDetected, onlineStatus | 状態 |
| Hub/Hub Plus/Hub Mini | — | — | — | 旧Hubは非表示 |
| Keypad | Keypad | createKey, deleteKey | — | 状態・操作 |
| Keypad Touch | Keypad Touch | createKey, deleteKey | battery, version | 状態・操作 |
| Keypad Vision | Keypad Vision | createKey, deleteKey | battery, version | 状態・操作 |
| Keypad Vision Pro | Keypad Vision Pro | createKey, deleteKey | battery, version | 状態・操作 |
| Lock | Smart Lock | lock, unlock, deadbolt | battery, version, lockState, doorState, calibrate | 状態・操作 |
| Lock Lite | Lock Lite | lock, unlock, deadbolt | battery, version, lockState, calibrate | 状態・操作 |
| Lock Pro | Smart Lock Pro | lock, unlock, deadbolt | battery, version, lockState, doorState, calibrate | 状態・操作 |
| Lock Pro Matter Enabled | Smart Lock Pro Wifi | lock, unlock, nightLatchUnlock, deadbolt | battery, version, lockState, doorState, calibrate, onlineStatus | 状態・操作 |
| Lock Ultra | Smart Lock Ultra | lock, unlock, deadbolt | battery, version, onlineStatus, lockState, doorState, calibrate | 状態・操作 |
| Lock Ultra Max | Smart Lock Ultra Max | lock, unlock, deadbolt | battery, version, lockState, doorState, calibrate | 状態・操作 |
| Lock Vision | Lock Vision | lock, unlock, deleteKey, createKey | battery, version, lockState, doorState, calibrate, onlineStatus | 状態・操作 |
| Lock Vision Pro | Lock Vision Pro | lock, unlock, deleteKey, createKey | battery, version, lockState, doorState, calibrate, onlineStatus | 状態・操作 |
| Video Doorbell | Video Doorbell | enableMotionDetection, disableMotionDetection | version, battery, online | 状態・操作 |
| Vision Doorbell | Vision Doorbell | — | version, battery, online | 状態 |
| Blind Tilt | Blind Tilt | setPosition, fullyOpen, closeUp, closeDown | version, calibrate, group, moving, direction, slidePosition | 状態・操作 |
| Curtain | Curtain | setPosition, turnOff, turnOn, pause | calibrate, group, moving, battery, version, slidePosition | 状態・操作 |
| Curtain 3 | Curtain3 | setPosition, turnOff, turnOn, pause | calibrate, group, moving, battery, version, slidePosition | 状態・操作 |
| Curtain 4 | Curtain4 | setPosition, turnOff, turnOn, pause | calibrate, group, moving, battery, version, slidePosition | 状態・操作 |
| Roller Shade | Roller Shade | setPosition | version, calibrate, battery, moving, slidePosition | 状態・操作 |

## Sensors and leak detection

| Product | API deviceType | Commands | Status fields | アプリ |
|---|---|---|---|---|
| Contact Sensor | Contact Sensor | — | battery, version, moveDetected, openState, brightness | 状態 |
| Meter | Meter | — | temperature, version, battery, humidity | 状態 |
| Meter Plus | MeterPlus | — | battery, version, temperature, humidity | 状態 |
| Meter Pro | MeterPro | — | battery, version, temperature, humidity | 状態 |
| Meter Pro CO2 | MeterPro(CO2) | — | battery, version, temperature, humidity, CO2 | 状態 |
| Motion Sensor | Motion Sensor | — | battery, version, moveDetected, brightness | 状態 |
| Outdoor Meter | WoIOSensor | — | battery, version, temperature, humidity | 状態 |
| Presence Sensor | Presence Sensor | — | battery, version, lightLevel, detected | 状態 |
| Water Leak Detector | Water Detector | — | battery, version, status | 状態 |
| Home Climate Panel | Home Climate Panel | — | battery, version, temperature, humidity, moveDetected, brightness | 状態 |
| Weather Station | WeatherStation | customQuote, cancelCustom, customPage | battery, version, temperature, humidity | 状態・操作 |

## Lights

| Product | API deviceType | Commands | Status fields | アプリ |
|---|---|---|---|---|
| Candle Warmer Lamp | Candle Warmer Lamp | turnOn, turnOff, toggle, setBrightness | onlineStatus, brightness, version, power | 状態・操作 |
| Ceiling Light | Ceiling Light | turnOn, turnOff, toggle, setBrightness, setColorTemperature | power, version, brightness, colorTemperature, onlineStatus | 状態・操作 |
| Ceiling Light Pro | Ceiling Light Pro | turnOn, turnOff, toggle, setBrightness, setColorTemperature | version, power, brightness, colorTemperature, onlineStatus | 状態・操作 |
| Color Bulb | Color Bulb | turnOn, turnOff, toggle, setBrightness, setColor, setColorTemperature | power, brightness, version, color, colorTemperature | 状態・操作 |
| Floor Lamp | Floor Lamp | turnOn, turnOff, toggle, setBrightness, setColor, setColorTemperature | online, version, power, brightness, color, colorTemperature | 状態・操作 |
| RGBIC Neon Rope Light | RGBIC Neon Rope Light | turnOn, turnOff, toggle, setBrightness, setColor, setLightEffect | version, power, onlineStatus, brightness, color | 状態・操作 |
| RGBIC Neon Wire Rope Light | RGBIC Neon Wire Rope Light | turnOn, turnOff, toggle, setBrightness, setColor, setLightEffect | version, power, onlineStatus, brightness, color, colorTemperature | 状態・操作 |
| RGBICWW Floor Lamp | RGBICWW Floor Lamp | turnOn, turnOff, toggle, setBrightness, setColorTemperature, setColor, setLightEffect | version, power, onlineStatus, brightness, color, colorTemperature | 状態・操作 |
| RGBICWW Strip Light | RGBICWW Strip Light | turnOn, turnOff, toggle, setBrightness, setColorTemperature, setColor, setLightEffect | version, power, onlineStatus, brightness, color, colorTemperature | 状態・操作 |
| Strip Light | Strip Light | turnOn, turnOff, toggle, setBrightness, setColor | power, version, brightness, color, onlineStatus | 状態・操作 |
| Strip Light 3 | Strip Light 3 | turnOn, turnOff, toggle, setBrightness, setColor, setColorTemperature | version, power, onlineStatus, brightness, color, colorTemperature | 状態・操作 |
| RGBICWW Light Bars | RGBICWW Light Bars | turnOff, turnOn, toggle, setBrightness, setColorTemperature, setColor, setBrightnessAndTemperature, setMusicColorMode, setMusicParamMode, setEffectColorMode, setEffectSpeedMode, setSegmentColorMode, setLightEffect | version, power, onlineStatus, brightness, color, colorTemperature | 状態・操作 |
| Permanent Outdoor Lights | Permanent Outdoor Lights | turnOn, turnOff, toggle, setBrightness, setColorTemperature, setColor, setLightEffect | version, power, onlineStatus, brightness, color, colorTemperature | 状態・操作 |
| RGBICWW Ceiling Light | RGBICWW Ceiling Light | turnOn, turnOff, toggle, turnOnMainLight, turnOffMainLight, turnOnColorLight, turnOffColorLight, setMainLightBrightness, setMainLightColorTemp, setColorLightBrightness, setColorLightRGB, setLightEffect | version, power, onlineStatus, mainLightPower, mainLightBrightness, mainLightColorTemp, colorLightPower, colorLightBrightness, colorLightRGB | 状態・操作 |

## Robot vacuums

| Product | API deviceType | Commands | Status fields | アプリ |
|---|---|---|---|---|
| Floor Cleaning Robot S10 | Robot Vacuum Cleaner S10 | startClean, addWaterForHumi, pause, dock, setVolume, selfClean, changeParam | deviceName, workingStatus, onlineStatus, battery, waterBaseBattery, taskType | 状態・操作 |
| Floor Cleaning Robot S20 | Robot Vacuum Cleaner S20 | startClean, addWaterForHumi, pause, dock, setVolume, selfClean, changeParam | deviceName, workingStatus, onlineStatus, battery, waterBaseBattery, taskType | 状態・操作 |
| Floor Cleaning Robot S30 | Robot Vacuum Cleaner S30 | startClean, pause, dock, setVolume, selfClean, changeParam | workingStatus, onlineStatus, battery, waterBaseBattery, taskType | 状態・操作 |
| K10+ Pro Combo | Robot Vacuum Cleaner K10+ Pro Combo | startClean, pause, dock, setVolume, changeParam | deviceName, workingStatus, onlineStatus, battery, taskType | 状態・操作 |
| K20+ Pro | Robot Vacuum Cleaner K20 Plus Pro | startClean, pause, dock, setVolume, changeParam | workingStatus, onlineStatus, battery, taskType | 状態・操作 |
| Mini Robot Vacuum K10+ | K10+ | start, stop, dock, PowLevel | deviceName, workingStatus, onlineStatus, battery | 状態・操作 |
| Mini Robot Vacuum K10+ Pro | K10+ Pro | start, stop, dock, PowLevel | deviceName, workingStatus, onlineStatus, battery | 状態・操作 |
| Robot Vacuum Cleaner S1 | Robot Vacuum Cleaner S1 | start, stop, dock, PowLevel | workingStatus, onlineStatus, battery | 状態・操作 |
| Robot Vacuum Cleaner S1 Plus | Robot Vacuum Cleaner S1 Plus | start, stop, dock, PowLevel | deviceName, workingStatus, onlineStatus, battery | 状態・操作 |
| Robot Vacuum K11+ | Robot Vacuum Cleaner K11+ | startClean, pause, dock, setVolume, changeParam | deviceName, enableCloudService, workingStatus, onlineStatus, battery, taskType | 状態・操作 |
| Robot Vacuum K11+ Pro | Robot Vacuum Cleaner K11 Plus Pro | startClean, pause, dock, setVolume, changeParam | workingStatus, onlineStatus, battery, taskType | 状態・操作 |

## Air, humidity, heating, and fans

| Product | API deviceType | Commands | Status fields | アプリ |
|---|---|---|---|---|
| Air Purifier PM2.5 | Air Purifier PM2.5 | turnOff, turnOn, setMode, setChildLock | power, version, mode, childLock | 状態・操作 |
| Air Purifier Table PM2.5 | Air Purifier Table PM2.5 | turnOff, turnOn, setMode, setChildLock | power, version, mode, childLock | 状態・操作 |
| Air Purifier Table VOC | Air Purifier Table VOC | turnOff, turnOn, setMode, setChildLock | power, version, mode, childLock | 状態・操作 |
| Air Purifier VOC | Air Purifier VOC | turnOff, turnOn, setMode, setChildLock | power, version, mode, childLock | 状態・操作 |
| Battery Circulator Fan | Battery Circulator Fan | turnOff, turnOn, setNightLightMode, setWindMode, setWindSpeed, closeDelay, setOscillation, setVerticalOscillation | deviceName, mode, version, battery, power, nightStatus, oscillation, verticalOscillation, chargingStatus, fanSpeed | 状態・操作 |
| Circulator Fan | Circulator Fan | turnOff, turnOn, setNightLightMode, setWindMode, setWindSpeed, closeDelay, setOscillation, setVerticalOscillation | deviceName, mode, version, power, nightStatus, oscillation, verticalOscillation, chargingStatus, fanSpeed | 状態・操作 |
| Evaporative Humidifier | Humidifier2 | turnOff, turnOn, setMode, setChildLock | power, humidity, mode, drying, childLock, filterElement, version | 状態・操作 |
| Evaporative Humidifier (Auto-refill) | Humidifier2 | turnOff, turnOn, setMode, setChildLock | power, humidity, mode, drying, childLock, filterElement, version | 状態・操作 |
| Humidifier | Humidifier | turnOff, turnOn, setMode | power, humidity, temperature, nebulizationEfficiency, auto, childLock, sound, lackWater | 状態・操作 |
| Smart Radiator Thermostat | Smart Radiator Thermostat | turnOn, turnOff, setMode, setManualModeTemperature | battery, mode, temperature, version | 状態・操作 |
| Standing Circulator Fan | Standing Fan | turnOff, turnOn, setNightLightMode, setWindMode, setWindSpeed, closeDelay, setOscillation, setVerticalOscillation | mode, version, power, nightStatus, oscillation, verticalOscillation, fanSpeed, battery, chargingStatus | 状態・操作 |
| Battery Circulator Fan 2 Pro | Battery Circulator Fan 2 Pro | turnOff, turnOn, setNightLightMode, setWindMode, setWindSpeed, setOscillation, setVerticalOscillation | mode, version, power, onlineStatus, nightStatus, oscillation, verticalOscillation, chargingStatus, fanSpeed | 状態・操作 |

## Plugs, relays, and garage controls

| Product | API deviceType | Commands | Status fields | アプリ |
|---|---|---|---|---|
| Garage Door Opener | Garage Door Opener | turnOn, turnOff | doorStatus, online, version | 状態・操作 |
| Outdoor Plug (EU) | Outdoor Plug (EU) | turnOn, turnOff, toggle | switchStatus, voltage, power, electricCurrent, usedElectricity, version, onlineStatus | 状態・操作 |
| Plug | Plug | turnOn, turnOff | power, version | 状態・操作 |
| Plug Mini (EU) | Plug Mini (EU) | turnOn, turnOff, toggle | switchStatus, voltage, power, electricCurrent, usedElectricity, version | 状態・操作 |
| Plug Mini (IT) | Plug Mini (IT) | turnOn, turnOff, toggle | switchStatus, voltage, power, electricCurrent, usedElectricity, version, onlineStatus | 状態・操作 |
| Plug Mini (JP) | Plug Mini (JP) | turnOn, turnOff, toggle | power, voltage, version, weight, electricityOfDay, electricCurrent | 状態・操作 |
| Plug Mini (US) | Plug Mini (US) | turnOn, turnOff, toggle | voltage, version, weight, electricityOfDay, electricCurrent | 状態・操作 |
| Relay Switch 1 | Relay Switch 1 | turnOn, turnOff, toggle, setMode | switchStatus, version, voltage, power, usedElectricity, electricCurrent | 状態・操作 |
| Relay Switch 1PM | Relay Switch 1PM | turnOn, turnOff, toggle, setMode | switchStatus, voltage, version, power, usedElectricity, electricCurrent | 状態・操作 |
| Relay Switch 2PM | Relay Switch 2PM | turnOn, turnOff, toggle, setMode, setPosition | online, switch1Status, switch2Status, switch1Voltage, switch2Voltage, version, switch1Power, switch2Power, switch1UsedElectricity, switch2UsedElectricity, switch1ElectricCurrent, switch2ElectricCurrent, calibrate, position, isStuck | 状態・操作 |

## Cameras and doorbells

| Product | API deviceType | Commands | Status fields | アプリ |
|---|---|---|---|---|
| Indoor Cam | — | — | — | 非表示 |
| Pan/Tilt Cam | — | — | — | 非表示 |
| Pan/Tilt Cam 2K | — | — | — | 非表示 |
| Pan/Tilt Cam Plus 2K | — | — | — | 非表示 |
| Pan/Tilt Cam Plus 3K | Pan/Tilt Cam Plus 3K | — | latestImage, imageUrl, expireAt | 状態 |
| Outdoor Pan/Tilt Cam 3K | Outdoor PTC 3K | — | latestImage | 状態 |
| Solar Pan/Tilt Cam 2K | Solar Pan/Tilt Cam 2K | enableMotionDetection, disableMotionDetection | version, battery, online, latestImage | 状態・操作 |
| Video Doorbell Add-on Monitor | — | — | — | 非表示 |
| Bot | Bot | turnOff, turnOn, press | power, battery, version, deviceMode | 状態・操作 |

## Remotes and other devices

| Product | API deviceType | Commands | Status fields | アプリ |
|---|---|---|---|---|
| Remote | — | — | — | 非表示 |
| AI Art Frame | AI Art Frame | next, previous, deleteImage, uploadImage | battery, displayMode, imageUrl, version | 状態・操作 |
| AI Art Frame 2 | AI Art Frame 2 | next, previous, deleteImage, uploadImage | battery, displayMode, imageUrl, onlineStatus, version | 状態・操作 |
| Virtual infrared remote devices | — | turnOn, turnOff, setAll, SetChannel, volumeAdd, volumeSub, channelAdd, channelSub, setMute, FastForward, Rewind, Next, Previous, Pause, Play, Stop, swing, timer, lowSpeed, middleSpeed, highSpeed, brightnessUp, brightnessDown | — | 操作・カスタム |
| Kata Friends | Kata Friends | mode, childLock, backHome, pictureTaking, snapshots, talk | version, battery, onlineStatus, mode, status, childLock, hospitalized | 状態・操作 |
| AI MindClip | AI MindClip | — | battery, chargingStatus, recordingStatus, uploadStatus, hasUntransferredFiles | 状態 |
| Universal Remote | remote with screen | — | version, battery, chargingStatus | 状態 |
| Wallet Finder Card | — | — | — | 非表示 |

## 旧表記の扱い

一覧の `deviceType` は前後の空白と英字の大小を無視して、登録名と完全一致する場合に認識します。[旧版の判定](https://github.com/0suu/SwitchBotController/blob/c9e0378/src/renderer/src/deviceDefinitions.ts)で使っていた短縮名、製品名、[公式CLI](https://github.com/OpenWonderLabs/switchbot-openapi-cli)の表記を含みます。例えば `S20` は認識し、`S200` は未知の機種として表示します。

| 旧表記の例 | アプリでの扱い |
|---|---|
| Curtain 3、Lock Ultra、Water Leak Detector | Curtain3、Smart Lock Ultra、Water Detector と同じ定義 |
| Meter Plus、Meter Pro CO2、Outdoor Meter | MeterPlus、MeterPro(CO2)、WoIOSensor と同じ定義。CO₂ は対応機種だけに表示 |
| Evaporative Humidifier、Smart Radiato Thermostat | Humidifier2、Smart Radiator Thermostat と同じ定義 |
| K10+ Pro Combo、S20、K11+ | それぞれのロボット掃除機の操作とパラメータを使用 |
| WoCeiling、WoCeilingPro | [公式のWebhook例](https://github.com/OpenWonderLabs/SwitchBotAPI/blob/main/devices/lighting/ceiling-light.md)にもある別名。Webhook の受信処理はありません |
| Plug Mini | 地域を推測せず、共通の電源操作と、応答に含まれる電源・スイッチの値を使用 |
| Smart Fan | [旧型の仕様](https://github.com/OpenWonderLabs/SwitchBotAPI/blob/main/README-v1.0.md)に合わせて電源と `setAllStatus` を使用。接続先は v1.1 のままで、旧型実機での動作は未確認 |
| Fan | 物理機器は従来のファン操作。赤外線リモコンは `remoteType` の操作を使用し、状態取得から除外 |
| Pan Tilt Cam | Pan/Tilt Cam と同じく物理機器は非表示 |

全表記は[機種定義の `matchers`](src/renderer/src/deviceDefinitions.ts)で確認できます。保存済みの並び順や確認設定は引き続き機器 ID を使うため、移行操作は不要です。

