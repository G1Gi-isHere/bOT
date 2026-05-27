import HTTP from 'node:http';

const PORT = process.env.PORT || 3000;

const HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>EraIstrefi — Minecraft AFK Bot</title>
  <meta name="description" content="EraIstrefi — an AFK Minecraft bot keeping your Aternos server alive 24/7." />
</head>
<body>
  <h3>EraIstrefi is online and watching.</h3>
</body>
</html>`;

const ROBOTS = `User-agent: *\nDisallow:\n`;

const server = HTTP.createServer((req, res) => {
	if (req.method === 'HEAD') {
		res.writeHead(200);
		res.end();
		return;
	}

	if (req.url === '/robots.txt') {
		res.writeHead(200, { 'Content-Type': 'text/plain' });
		res.end(ROBOTS);
		return;
	}

	res.writeHead(200, {
		'Content-Type': 'text/html',
		'Access-Control-Allow-Origin': '*',
		'Cache-Control': 'no-cache',
	});
	res.end(HTML);
});

export default (): void => {
	server.listen(+PORT, '0.0.0.0', () =>
		console.log(`[Web] UptimeRobot server ready on port ${PORT}`)
	);
};
