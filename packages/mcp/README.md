# bord-mcp

An MCP server that lets an AI assistant such as Claude read your car through an ELM327 or STN adapter. It only reads: it has no command for clearing codes, writing or moving parts.

> Tested with simulated cars and adapters, not yet on a real car. You use it at your own risk.

## Try it with a simulated car

```
claude mcp add bord-car -- npx -y bord-mcp --demo duster
```

For other MCP clients:

```json
{ "mcpServers": { "bord-car": { "command": "npx", "args": ["-y", "bord-mcp", "--demo", "duster"] } } }
```

## Use a real adapter

| Adapter | Options |
|---|---|
| Wi-Fi | `--wifi 192.168.0.10:35000` |
| USB or paired Bluetooth, macOS and Linux | `--serial /dev/cu.OBDII --baud 38400` |

On Windows only Wi-Fi adapters work. Add `--profile Dacia-Duster --year 2018` for brand-specific sensors; the assistant can find profile names with `search_car_profiles`.

An adapter accepts one program at a time, so close other OBD apps first. The assistant cannot choose or change the adapter address.

## Tools

- `get_car_info`: protocol, adapter, battery and brand
- `read_trouble_codes`: codes, saved conditions and emission tests
- `read_sensors`: live values
- `scan_modules`: every module on a CAN car, only while parked
- `lookup_trouble_code`, `search_car_profiles`, `list_car_sensors`, `check_command_safety`, `list_dashboard_options`, `create_dashboard`

## Your data

What the program reads goes to the AI assistant you connect. The last six characters of the vehicle serial number are always hidden. Code explanations and car profiles are downloaded from https://obd.ionelul.com, so those need internet.

The code is under the MIT license. Car profiles come from [OBDb](https://github.com/OBDb) (CC BY-SA 4.0) and code descriptions from [OBDex](https://github.com/foerbsnavi/OBDex) (CC0).
