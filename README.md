<img src="admin/iot.svg" style="width: 100px;"/>

# ioBroker IoT Adapter

![Number of Installations](http://iobroker.live/badges/iot-installed.svg)
![Number of Installations](http://iobroker.live/badges/iot-stable.svg)
[![NPM version](http://img.shields.io/npm/v/iobroker.iot.svg)](https://www.npmjs.com/package/iobroker.iot)

![Test and Release](https://github.com/ioBroker/ioBroker.iot/workflows/Test%20and%20Release/badge.svg)
[![Translation status](https://weblate.iobroker.net/widgets/adapters/-/iot/svg-badge.svg)](https://weblate.iobroker.net/engage/adapters/?utm_source=widget)
[![Downloads](https://img.shields.io/npm/dm/iobroker.iot.svg)](https://www.npmjs.com/package/iobroker.iot)

This adapter is ONLY for communication with Amazon Alexa, Google Home and Nightscout.
It is not for remote access to your ioBroker instance. Use ioBroker.cloud adapter for that.

**This adapter uses Sentry libraries to automatically report exceptions and code errors to the developers.** For more details and for information how to disable the error reporting see [Sentry-Plugin Documentation](https://github.com/ioBroker/plugin-sentry#plugin-sentry)! Sentry reporting is used starting with js-controller 3.0.

## Getting Started

### What does this adapter do?

This adapter connects your ioBroker devices to voice assistants like Amazon Alexa and Google Home. It automatically creates virtual smart home devices that can be controlled by voice commands.

### Basic Concepts

**Enumerations** are ioBroker's way of organizing your devices. There are two types:
- **Rooms**: Locations like "Living Room", "Bedroom", "Kitchen"
- **Functions**: Device types like "Light", "Heating", "Blinds"

**Smart Names** are the names that voice assistants (Alexa, Google Home) use to identify your devices. The adapter automatically generates these names by combining room and function information (e.g., "Living Room Light").

### How it works:

1. You organize your ioBroker states into **rooms** and **functions** using enumerations
2. The adapter automatically detects devices and creates smart names like "Living Room Light" or "Bedroom Heating"
3. These virtual devices become available in Alexa or Google Home
4. You can control them with voice commands like "Alexa, turn on Living Room Light"

### Prerequisites

To use the iot adapter, you should first register on the ioBroker cloud [https://iobroker.pro](https://iobroker.pro).

Note: Humidity sensor cannot be shown alone without temperature sensor, because Alexa and Google Home do not support such devices.

[Reference to google API type settings](https://developers.google.com/actions/smarthome/guides/)

![Intro](img/intro.png)

## Settings

### Language

This setting controls the language used for automatically generated device names.

- **"default"**: Smart names will use the original names from your ioBroker enumerations (rooms and functions) without translation
- **Specific language** (e.g., English, German): All known room and function names will be translated into the selected language

**Example:**
- If your enumeration is called "Wohnzimmer" (German for Living Room) and you select English as language, the device will be called "Living Room Light" in Alexa/Google Home
- If you select "default", it will stay as "Wohnzimmer Light"

This is useful for demonstration purposes or when you want to quickly switch between languages.

### Place function in names first

This setting changes the order of words in automatically generated device names.

By default, the adapter creates device names by combining the **room name** and **function name**.

- **If unchecked (default)**: The room comes first → "Living Room Dimmer"
- **If checked**: The function comes first → "Dimmer Living Room"

**Why change this?** Some people find it more natural to say "Alexa, turn on Dimmer Living Room" instead of "Alexa, turn on Living Room Dimmer". Choose what sounds better in your language.

### Concatenate words with

This setting adds a connecting word between the room and function names in automatically generated device names.

**Example:**
- **Without** this setting: "Dimmer Living Room" or "Living Room Dimmer"
- **With** "in" as connecting word: "Dimmer in Living Room" or "Living Room in Dimmer"

**Important:** It's generally **not recommended** to use this feature because:
- Voice assistants have to recognize an extra word, which can lead to misunderstandings
- Simpler names work more reliably with voice commands

Leave this empty unless you have a specific reason to add connecting words.

### OFF level for switches

Some groups consist of mixed devices: dimmers and switches. It is allowed to control them with "ON" and "OFF" commands and with percents.
If command is `Set to 30%` and the `OFF level is 30%` so the switches will be turned on. By command "Set to 25%" all switches will be turned OFF.

Additionally, if the command is "OFF", so the adapter will remember the current dimmer level if the actual value is over or equal to the "30%".
Later when the new "ON" command comes, the adapter will switch the dimmer not to 100% but to the level in memory.

Example:

-   Assume, that _OFF level_ is 30%.
-   Virtual device "Light" has two physical devices: _switch_ and _dimmer_.
-   Command: "set the light to 40%". The adapter will remember this value for _dimmer_, will set it for "dimmer" and will turn the _switch_ ON.
-   Command: "turn the light off". The adapter will set the _dimmer_ to 0% and will turn off the _switch_.
-   Command: "turn on the light". _dimmer_ => 40%, _switch_ => ON.
-   Command: "set the light to 20%". _dimmer_ => 20%, _switch_ => OFF. The value for dimmer will not be remembered, because it is bellow _OFF level_.
-   Command: "turn on the light". _dimmer_ => 40%, _switch_ => ON.

### by ON

You can select the behavior of ON command will come for the number state. The specific value can be selected, or the last non-zero value will be used.

### Write response to

For every command, the text response will be generated. You can define here the Object ID, where this text must be written to. E.g. _sayit.0.tts.text_.

### Colors

The channel needs 3-5 states with the following roles:

-   `level.color.saturation` - required for detection of the channel,
-   `level.color.hue`,
-   `level.dimmer`,
-   `switch` - optional,
-   `level.color.temperature` (optional)

```
Alexa, set the "device name" to "color"
Alexa, turn the light fuchsia
Alexa, set the bedroom light to red
Alexa, change the kitchen to the color chocolate
```

### Lock

To have the possibility to lock the locks, the state must have the role `switch.lock` and have `native.LOCK_VALUE` to determine the lock state.
If you need a separate Value to control the Lock, you can use `native.CONTROL VALUE`.

```
Alexa, is "lock name" locked/unlocked
Alexa, lock the "lock name"
```

## How device names are generated

The adapter automatically creates virtual smart home devices by combining information from your ioBroker setup.

### Understanding Enumerations

Enumerations are ioBroker's a built-in way to organize devices:
- **Rooms enumeration**: Contains locations (living room, bathroom, bedroom, kitchen, etc.)
- **Functions enumeration**: Contains device types (light, blind, heating, etc.)

### Requirements for automatic detection

For a state (device) to be automatically included in smart home control, it must meet these conditions:

1. **Must be in a function enumeration** (e.g., "Light", "Heating", "Blinds")
2. **Must have the correct role**: `state`, `switch`, or `level.*` (like `level.dimmer`)
   - If the entire channel is in the function enumeration, individual states don't need specific roles
3. **Must be writable**: `common.write` must be `true`
4. **Special requirements:**
   - Dimmers must have `common.type` as `number`
   - Heating must have `common.unit` as `°C`, `°F`, or `°K` and `common.type` as `number`

### How names are created

The adapter combines room and function information to create meaningful names:

**Example:**
- You have a light switch in the living room
- The state is in enumeration "Light" (function) and "Living Room" (room)
- The generated name will be: **"Living Room Light"**

**Multiple devices of the same type:**
All lights in the living room are grouped together under the same virtual device "Living Room Light". When you say "Alexa, turn on Living Room Light", all lights in that room will turn on.

**Device without room:**
If a state is only in a function enumeration (e.g., "Light") but not in any room, the original state name will be used.

### Custom names with smartName

You can override automatic naming:
- Set `common.smartName` to your preferred name → The device will use this exact name
- Set `common.smartName` to `false` → The device will be excluded from smart home control

### Manual configuration

The configuration dialog allows you to manually adjust which states are included and how they are grouped:
![Configuration](img/configuration.png)

**Renaming:**
- **Single-state groups**: Can be renamed (uses the state's smartName)
- **Multi-state groups**: Must be renamed by changing the enumeration names

### Creating custom groups

To create your own device groups:
- Use the "scenes" adapter
- Create a "script" in the JavaScript adapter

### Replaces

You can specify strings that could be automatically replaced in the device names. E.g., if you set replaces to:
`.STATE,.LEVEL`, so all `.STATE` and `.LEVEL` will be deleted from names. Be careful with spaces.
If you set `.STATE, .LEVEL`, so `.STATE` and `.LEVEL` will be replaced and not `.LEVEL`.

## Helper states

-   `smart.lastObjectID`: This state will be set if only one device was controlled by home skill (alexa, google home).
-   `smart.lastFunction`: Function name (if exists) for which last command was executed.
-   `smart.lastRoom`: Room name (if exists) for which last command was executed.
-   `smart.lastCommand`: Last executed command. Command can be: `true(ON)`, `false(OFF)`, `number(%)`, `-X(decrease at x)`, `+X(increase at X)`
-   `smart.lastResponse`: Textual response on command. It can be sent to some `text2speech` (`sayit`) engine.

## Toggle mode

Alexa v3 supports toggle mode.
It means that if you say "Alexa, turn on the light" and the light is already on, it will be turned off.

## IFTTT

[instructions](doc/ifttt.md)

## Google Home

If you see the following error message in the log: `[GHOME] Invalid URL Pro key. Status auto-update is disabled you can set states but receive states only manually`.
So you must generate the URL-Key anew:

![Url key](img/url_key.png)

## Services

There is a possibility to send messages to cloud adapter.
If you call `[POST]https://service.iobroker.in/v1/iotService?service=custom_<NAME>&key=<XXX>&user=<USER_EMAIL>` und value as payload.

`curl --data "myString" https://service.iobroker.in/v1/iotService?service=custom_<NAME>&key=<XXX>&user=<USER_EMAIL>`

or

`[GET]https://service.iobroker.in/v1/iotService?service=custom_<NAME>&key=<XXX>&user=<USER_EMAIL>&data=myString`

If you set in the settings the field teh "White list for services" the name `custom_test`, and call with "custom_test" as the service name, the state **cloud.0.services.custom_test** will be set to _myString_.

You may write "\*" in the white list and all services will be allowed.

Here you can find instructions on how to use it with [tasker](doc/tasker.md).

IFTTT service is allowed only if an IFTTT key is set.

Reserved names are `ifttt`, `text2command`, `simpleApi`, `swagger`. These must be used without the `custom_` prefix.

You can ask by message the valid URL for service too:

```js
sendTo('iot.0', 'getServiceEndpoint', { serviceName: 'custom_myService' }, result =>
    console.log(JSON.stringify(result)),
);
// Output: {"result":
//  {"url": "https://service.iobroker.in/v1/iotService?key=xxx&user=uuu&service=custom_myService",
//   "stateID":"iot.0.services.myService",
//   "warning":"Service name is not in white list"
//  }}
```

### `text2command`

You may write `text2command` in white list, you can send POST request to `https://service.iobroker.in/v1/iotService?service=text2command&key=<user-app-key>&user=<USER_EMAIL>` to write data into `text2command.X.text` variable.

You can use GET method too `https://service.iobroker.in/v1/iotService?service=text2command&key=<user-app-key>&user=<USER_EMAIL>&data=<MY COMMAND>`

`X` can be defined in settings by the "Use text2command instance" option.

## Custom skill

The answers for the custom skill can be processed in two ways:

-   `text2command`
-   `javascript`

### `text2command`

if `text2command` instance is defined in the configuration dialog, so the question will be sent to the instance.

`text2command` must be configured that the expected phrase will be parsed and the answer will be given back.

### `Javascript`

There is a possibility to process the question directly with the script. It is activated by default if no `text2command` instance is selected.

If `text2command` instance is defined, so this instance must provide the answer and the answer from _script_ will be ignored.

The adapter will provide the details in two states with different detail level

-   `smart.lastCommand` contains the received text including info about the type of query (intent). Example: `askDevice Status Rasenmäher`
-   `smart.lastCommandObj` contains an JSON string that can be parsed to an object containing the following information
    -   `words` contain the received words in an array
    -   `intent` contains the type of query. Possible values currently are:
        -   v1 Skill: `askDevice`, `controlDevice`, `actionStart`, `actionEnd`, `askWhen`, `askWhere`, `askWho`
        -   v2 Skill: `queryIntent` when the full said text was captured, `controlDevice` for fallback with only partial text
    -   `deviceId` contains a deviceId identifying the device the request was sent to, delivered by Amazon, will be empty string if not provided
    -   `deviceRoom` contains a mapped room identifier you can configure in iot admin UI for collected deviceIds
    -   `sessionId` contains a sessionId of the Skill session, should be the same if multiple commands were spoken, delivered by Amazon, will be empty string if not provided
    -   `userId` contains a userId from the device owner (or maybe later the user that was interacting with the skill), delivered by Amazon, will be empty string if not provided
    -   `userName` contains a mapped username you can configure in iot admin UI for collected userIds
    -   `lastResponse` contains the last text spoken by Alexa in the same session, e.g. the text from `Starte Dialog mit ...` or the response set via `smart.lastResponse`; empty string for a new session

More details on how the words are detected and what type of queries the Alexa Custom Skill differentiates, please check https://forum.iobroker.net/viewtopic.php?f=37&t=17452 .

**Return result via smart.lastResponse state**

The response needs to be sent within 200ms in the state `smart.lastResponse`, and can be a simple text string or a JSON object.
If it is a text string, then this text will be sent as a response to the skill.
If the text is a JSON object, then the following keys can be used:

-   `responseText` needs to contain the text to return to Amazon
-   `shouldEndSession` is a boolean and controls if the session is closed after the response was spoken or stays open to accept another voice input.
-   `sessionId` needs to contain the sessionId the response is meant for. Ideally, provide it to allow concurrent sessions. If not provided, the first session that expects a response is assumed.

**Return result via the message to iot instance**

The iot instance also accepts a message with the name "alexaCustomResponse" containing the key "response" with an object that can contain the keys `responseText` and `shouldEndSession` and `sessionId` as described above.
There will be no response from the iot instance to the message!

**Example of a script that uses texts**

```js
// important, that ack=true
on({ id: 'iot.0.smart.lastCommand', ack: true, change: 'any' }, obj => {
    // you have 200ms to prepare the answer and to write it into iot.X.smart.lastResponse
    setState('iot.0.smart.lastResponse', 'Received phrase is: ' + obj.state.val); // important, that ack=false (default)
});
```

**Example of a script that uses JSON objects**

```js
// important, that ack=true
on({ id: 'iot.0.smart.lastCommandObj', ack: true, change: 'any' }, obj => {
    // you have 200ms to prepare the answer and to write it into iot.X.smart.lastResponse
    const request = JSON.parse(obj.state.val);
    const response = {
        responseText: 'Received phrase is: ' + request.words.join(' ') + '. Bye',
        shouldEndSession: true,
        sessionId: request.sessionId,
    };

    // Return response via state
    setState('iot.0.smart.lastResponse', JSON.stringify(response)); // important, that ack=false (default)

    // or alternatively return as message
    sendTo('iot.0', 'alexaCustomResponse', response);
});
```

### Private cloud

If you use private skill/action/навык for communication with `Alexa/Google Home/Алиса` so you have the possibility to use IoT instance to process the requests from it.

E.g. for `yandex alice`:

```js
const OBJECT_FROM_ALISA_SERVICE = {}; // object from alisa service or empty object
OBJECT_FROM_ALISA_SERVICE.alisa = '/path/v1.0/user/devices'; // called URL, 'path' could be any text, but it must be there
sendTo('iot.0', 'private', { type: 'alisa', request: OBJECT_FROM_ALISA_SERVICE }, response => {
    // Send this response back to alisa service
    console.log(JSON.stringify(response));
});
```

The following types are supported:

-   `alexa` - acting with Amazon Alexa or Amazon Custom Skill
-   `ghome` - acting with Google Actions via Google Home
-   `alisa` - acting with Yandex Алиса
-   `ifttt` - acting like IFTTT (actually not required, but for tests purposes)

## Yandex Алиса

[instructions](doc/alisa.md)

## Send messages to app

From version 1.15.x you can send messages to `ioBroker Visu` application ([Android](https://play.google.com/store/apps/details?id=com.iobroker.visu) and [iOS](https://apps.apple.com/de/app/iobroker-visu/id1673095774)).
For that, you need to write the following states:

```js
setState('iot.0.app.expire', 60); // optional. Time in seconds
setState('iot.0.app.priority', 'normal'); // optional. Priority: 'high' or 'normal'
setState('iot.0.app.title', 'ioBroker'); // optional. Default "ioBroker"
setState('iot.0.app.message', 'Message text'); // important, that ack=false (default)

// or just one state (this also allows to use payload -> `actions`, `devices` and `openUrl` property)
// only message is mandatory. All other are optional
// Note that, if you are using `actions`or `devices`, the app needs to handle the notification in the background before showing it
// in some scenarios, e.g. low power or spamming to many notifications the OS may decide to not show the notification at all
setState('iot.0.app.message', JSON.stringify({
  message: 'Message text',
  title: 'ioBroker',
  expire: 60,
  priority: 'normal', 
  payload: {
      devices: JSON.stringify(['iPhone von Maelle', 'iPhone von Max']), // devices to send the message to, if not given send to all - requires Visu App 1.4.0
      openUrl: 'https://www.iobroker.net', // opens a link when clicking on the notification
      actions: JSON.stringify([ // actions to respond to the notification - requires Visu App 1.4.0
          { buttonTitle: 'Yes', identifier: 'home:yes' }, // The app will display the button title and on clicking the identifier will be set to the state `iot.0.app.devices.<deviceName>.actionResponse`
          { buttonTitle: 'No', identifier: 'home:no' }
      ])
  }
})); // important, that ack=false (default)
```

## Todo

-   Smart names must have higher priority as groups

<!--
	Placeholder for the next version (at the beginning of the line):
	### **WORK IN PROGRESS**
-->
## Changelog
### **WORK IN PROGRESS**
- (@GermanBluefox) Removed unused blood sugar settings from the configuration (#759)
- (@GermanBluefox) Custom skill: the intent queryIntentFillWords does not add "Fill Words" to the recognized words anymore (#675)
- (@GermanBluefox) [GHOME] Scenes (and reboot and camera stream) are not included in the state report anymore, so Google does not reject the whole report with INVALID_ARGUMENT (#1308)
- (@GermanBluefox) Admin 7.6.17 or newer is required, and `process.env` is not used anymore (repository checker E1090, E5049)
- (@GermanBluefox) [GHOME] A scene can be deactivated, and a command for several scenes acts on all of them in the same way

### 7.1.9 (2026-11-21)
- (@GermanBluefox) Alexa V3: discovery size limit is now checked against the compressed size, so large installations are no longer truncated (#1294)
- (@GermanBluefox) [GHOME] Ignored devices (smartName = false) are logged as debug instead of warn, message clarified (#450)
- (@GermanBluefox) Added `lastResponse` to `smart.lastCommandObj` with the last text spoken by Alexa in the current custom skill session (#574)

### 7.1.8 (2026-11-03)
- (@GermanBluefox) Google Home: values are converted into the units and ranges of Google (brightness and position in %, color temperature from mired or % into Kelvin within the range of the device), and a state report contains no internal names anymore. This fixes the error "Cannot updateState: INVALID_ARGUMENT"
- (@GermanBluefox) Google Home: lights with hue and saturation or with separate red, green and blue states report and set the color correctly, and a new color does not change the brightness anymore
- (@GermanBluefox) Google Home: blinds report the position from ACTUAL instead of SET

### 7.1.7 (2026-11-02)
- (@GermanBluefox) Admin shows a warning on the update from a version before 7.1.6: Alexa routines with blinds must be edited once
- (@GermanBluefox) Alexa V3: Alexa may ask for the state of all devices, so the tiles of thermostats, lights, plugs etc. in the Alexa app show their values instead of loading forever. A new device discovery in Alexa is required
- (@GermanBluefox) Alexa V3: a state with `min` or `max` set to null or empty no longer gets null instead of the value from Alexa, e.g. the temperature of a thermostat
- (@GermanBluefox) Alexa V3: color lights report a valid color to Alexa, also without a saturation state
- (@GermanBluefox) Alexa V3 tab: a state added to an existing device is added to it instead of becoming its own device
- (@GermanBluefox) Alexa V3: states with the old Alexa V2 type SCENE_TRIGGER or ACTIVITY_TRIGGER (e.g. of the scene adapter) are offered to Alexa as scenes again
- (@GermanBluefox) Alexa V3: HomeMatic devices report their reachability from UNREACH again
- (@GermanBluefox) Alexa V3: thermostats with modes unknown to Alexa (e.g. MANU) send no empty or double modes in the discovery
- (@GermanBluefox) Custom skill: "Starte Dialog" is not said twice anymore, and answers in SSML (`<speak>...`) are spoken
- (@GermanBluefox) Google Home: own attributes of a trait are kept, and a thermostat with its own mode state reports this mode
- (@GermanBluefox) The request of the Alexa V3 devices by the GUI is logged on debug level

### 7.1.6 (2026-10-19)
- (@jtolksdo) Alexa V3: blinds are announced as RangeController "Blind.Lift" and understand "open/close". "Down/up" without an amount closes/opens the blind fully. A new device discovery in Alexa is required. **Breaking:** existing Alexa routines with blinds stop working and must be edited once (remove the blind from the routine, add it again and save). The discovery of a blind is about 600 characters bigger
- (@jtolksdo) Alexa V3: "down" without an amount lowers a slider instead of raising it
- (@jtolksdo) Alexa V3: all names of a comma-separated smart name get the new value of a state
- (@GermanBluefox) Alexa V3: several RangeControllers in one device (e.g. a blind and a slider) are discovered and controlled separately

### 7.1.5 (2026-10-14)
- (@GermanBluefox) Alexa V3: a request that fails with an exception is answered with INTERNAL_ERROR instead of "Service is disabled", and the error is logged
- (@Gehli23) Fixed detection of thermostats in Alexa V3 with type-detector 6 (`requiredOneOf` states)
- (@GermanBluefox) Alexa V3: removed, renamed and new devices are reported to Alexa without a new discovery, but it is not yet active in the cloud
- (@GermanBluefox) Alexa V3: error answers carry the correlation token and endpoint of the request, and a device that is gone is reported as NO_SUCH_ENDPOINT
- (ioBroker-Bot) Adapter requires js-controller >= 6.0.11 now.

[Older changelogs can be found there](CHANGELOG_OLD.md)

## License

The MIT License (MIT)

Copyright (c) 2018-2026 bluefox <dogafox@gmail.com>

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
