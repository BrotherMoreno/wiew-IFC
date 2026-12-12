# Política de seguridad
Si encuentras una vulnerabilidad, **no abras un issue público**. Usa *Security → Report a vulnerability* en GitHub (Private vulnerability reporting).
Responderemos en un plazo razonable. Versiones soportadas: la última publicada.

Notas de diseño: el puente `postMessage` exige una lista explícita de `allowedOrigins`; el visor no ejecuta código del IFC y procesa el archivo dentro de un Web Worker.
