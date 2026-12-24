import { ScrollViewStyleReset, useServerDocumentContext } from 'expo-router/html';
import type { PropsWithChildren } from 'react';

export default function Root({ children }: PropsWithChildren) {
  const { bodyAttributes, bodyNodes, htmlAttributes, headNodes } = useServerDocumentContext();

  return (
    <html lang="en" {...htmlAttributes}>
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />
        <title>saveyourupiah</title>
        <meta name="theme-color" content="#111A14" />
        <ScrollViewStyleReset />
        {headNodes}
      </head>
      <body {...bodyAttributes} style={{ backgroundColor: '#111A14', color: '#EFEFEF' }}>
        {children}
        {bodyNodes}
      </body>
    </html>
  );
}
